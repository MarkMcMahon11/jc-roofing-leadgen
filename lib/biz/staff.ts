// Named supplier staff: every merchant has a manager, counter, two yard pickers and two drivers with real-looking
// (fictional demo) names, so the manager can see who is picking and who is driving each order. Real companies (Healeys)
// have their own people instead, by name, and only them (see REAL_TEAMS).
import type { Db, Order, User } from "../types";

type Slot = { slot: string; role: User["role"] };
export const SUPPLIER_SLOTS: Slot[] = [
  { slot: "manager", role: "manager" }, { slot: "counter", role: "counter" },
  { slot: "yard", role: "yard" }, { slot: "yard2", role: "yard" },
  { slot: "driver", role: "driver" }, { slot: "driver2", role: "driver" },
];
const FIRST = ["Gary", "Ross", "Kirsty", "Fraser", "Lorna", "Callum", "Shona", "Euan", "Morven", "Craig", "Iona", "Hamish", "Fiona", "Stuart", "Kenny", "Rhona", "Alasdair", "Jill", "Graeme", "Ishbel", "Dougie", "Eilidh", "Neil", "Carol"];
const LAST = ["Bell", "Kerr", "Maxwell", "Irving", "Grieve", "Halliday", "Rae", "Carruthers", "Murray", "Tait", "Graham", "Little", "Elliot", "Moffat", "Bryce", "Laidlaw", "Kirkpatrick", "Hyslop", "Wallace", "Rennie"];
const GENERIC = new Set(["Yard manager", "Counter staff", "Yard picker", "Delivery driver"]);
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
export const staffUserId = (orgId: string, slot: string) => (orgId === "healeys" ? `h-${slot}` : `${orgId}-${slot}`);
const nameFor = (orgId: string, slot: string, taken: Set<string>) => {
  let h = hash(`${orgId}|${slot}`);
  for (let i = 0; i < 200; i++) {
    const n = `${FIRST[h % FIRST.length]} ${LAST[(h >>> 8) % LAST.length]}`;
    if (!taken.has(n)) return n;
    h = hash(`${h}|${i}`);
  }
  return `${FIRST[h % FIRST.length]} ${LAST[(h >>> 8) % LAST.length]} ${taken.size}`; // never loops forever
};

/**
 * Real companies' own people, by slot, as the company gave them (first names). In the demo these companies have exactly
 * these accounts: no made-up second picker or driver.
 */
export const REAL_TEAMS: Record<string, Partial<Record<string, string>>> = {
  healeys: { manager: "Chris", counter: "Josh", yard: "Leroy", driver: "Rab" },
};
const slotsFor = (orgId: string) => {
  const team = REAL_TEAMS[orgId];
  return team ? SUPPLIER_SLOTS.filter((s) => team[s.slot]) : SUPPLIER_SLOTS;
};

/** Give every supplier its named team (renames the old generic accounts, adds the second picker and driver). Mutates db. */
export function ensureStaff(db: Db) {
  const taken = new Set(db.users.map((u) => u.name));
  for (const org of db.orgs.filter((o) => o.kind === "supplier")) {
    const team = REAL_TEAMS[org.id];
    for (const { slot, role } of slotsFor(org.id)) {
      const id = staffUserId(org.id, slot);
      const u = db.users.find((x) => x.id === id);
      const real = team?.[slot];
      if (u) {
        if (real) u.name = real;
        else if (GENERIC.has(u.name)) { u.name = nameFor(org.id, slot, taken); taken.add(u.name); }
        continue;
      }
      const name = real ?? nameFor(org.id, slot, taken);
      taken.add(name);
      db.users.push({ id, orgId: org.id, name, role });
    }
    // Orders already moving with nobody named on them: say who (whoever moved it, else share between the two, if there are two)
    for (const o of db.orders) {
      if (o.supplierId !== org.id) continue;
      const by = (kind: string) => [...o.events].reverse().find((e) => e.kind === kind)?.by;
      const pickOne = (slot1: string, slot2: string, who?: string) => {
        const u = who ? db.users.find((x) => x.id === who && x.orgId === org.id) : undefined;
        const two = db.users.some((x) => x.id === staffUserId(org.id, slot2));
        return u?.id ?? staffUserId(org.id, two && hash(o.id) % 2 ? slot2 : slot1);
      };
      if (!o.pickerId && ["picking", "ready", "dispatched"].includes(o.status)) o.pickerId = pickOne("yard", "yard2", by("picking"));
      if (!o.driverId && o.status === "dispatched" && o.fulfilment === "delivery") o.driverId = pickOne("driver", "driver2", by("dispatched"));
    }
  }
  applyRealTeams(db);
}

/**
 * Real companies keep exactly their own people: their names are set, and any extra demo account (the old second picker or
 * driver) is folded into the first person in the same role, so orders, stock moves and history still point at someone.
 * Safe to run on every read (does nothing once applied). Mutates db.
 */
export function applyRealTeams(db: Db) {
  for (const [orgId, team] of Object.entries(REAL_TEAMS)) {
    if (!db.orgs.some((o) => o.id === orgId)) continue;
    for (const { slot, role } of SUPPLIER_SLOTS) {
      const id = staffUserId(orgId, slot);
      const u = db.users.find((x) => x.id === id);
      const real = team[slot];
      if (real) {
        if (u && u.name !== real) u.name = real;
        continue;
      }
      if (!u) continue;
      const keep = SUPPLIER_SLOTS.find((s) => s.role === role && team[s.slot]);
      if (!keep) continue; // no one in that role to hand the work to: leave the account alone
      const to = staffUserId(orgId, keep.slot);
      const swap = <T extends string | undefined>(v: T): T => (v === id ? (to as T) : v);
      for (const o of db.orders) {
        o.placedBy = swap(o.placedBy); o.pickerId = swap(o.pickerId); o.driverId = swap(o.driverId);
        for (const e of o.events) e.by = swap(e.by);
        for (const l of o.lines) l.pickedBy = swap(l.pickedBy);
        if (o.track) o.track.by = swap(o.track.by);
      }
      for (const m of db.movements) m.by = swap(m.by);
      for (const p of db.purchaseOrders) p.by = swap(p.by);
      for (const n of db.notifications) {
        n.userId = swap(n.userId);
        if (n.readBy.includes(id)) n.readBy = [...new Set(n.readBy.map(swap))];
      }
      // the removed account's own consent and data requests go with it
      db.legalAcceptances = db.legalAcceptances.filter((a) => a.userId !== id);
      db.dataRequests = db.dataRequests.filter((r) => r.userId !== id);
      db.users = db.users.filter((x) => x.id !== id);
    }
  }
}

/**
 * Demo only: mobiles for signing in by text code, from Ofcom's range for TV and drama (07700 900xxx), which never
 * reaches a real phone. Healeys' and Cairn Campbell's people, so the sign-in can be shown in either demo.
 */
export const DEMO_PHONES: Record<string, string> = {
  "h-manager": "+447700900101", "h-counter": "+447700900102", "h-yard": "+447700900103", "h-driver": "+447700900104",
  "cairn-owner": "+447700900201", "cairn-office": "+447700900202", "cairn-crew": "+447700900203",
};
/** Give the demo people above their number when they don't have one (never a number someone else already uses). */
export function applyDemoPhones(db: Db) {
  for (const [id, phone] of Object.entries(DEMO_PHONES)) {
    const u = db.users.find((x) => x.id === id);
    if (u && !u.phone && !db.users.some((x) => x.phone === phone)) u.phone = phone;
  }
}

/** Has this person any work on record (named on an order, did something on one, moved stock, ordered stock, checked money)?
 *  Then they stay on the team, so the history keeps their name. */
export function hasHistory(db: Db, id: string) {
  return db.orders.some((o) => o.placedBy === id || o.pickerId === id || o.driverId === id || o.track?.by === id || o.events.some((e) => e.by === id) || o.lines.some((l) => l.pickedBy === id))
    || db.movements.some((m) => m.by === id) || db.purchaseOrders.some((p) => p.by === id) || db.moneyChecks.some((c) => c.by === id);
}

/** What a manager can take someone on as (managers are set up with the company). */
export const STAFF_ROLES = ["yard", "driver", "counter"] as const;

export const canPick = (u: User) => u.role === "yard" || u.role === "manager" || u.role === "counter";
export const canDrive = (u: User) => u.role === "driver" || u.role === "manager";
export const firstName = (n: string) => n.split(" ")[0];

/** Who is doing what today, per member of staff, for the manager's "Team today" card. */
export function teamToday(db: Db, supplierId: string) {
  const open = db.orders.filter((o) => o.supplierId === supplierId && ["accepted", "picking", "ready", "dispatched"].includes(o.status));
  return db.users.filter((u) => u.orgId === supplierId && u.role !== "manager").map((u) => {
    const mine = (pred: (o: Order) => boolean) => open.filter(pred).map((o) => ({ id: o.id, status: o.status }));
    return {
      id: u.id, name: u.name, role: u.role,
      picking: mine((o) => o.pickerId === u.id && o.status === "picking"),
      toPick: mine((o) => o.pickerId === u.id && o.status === "accepted"),
      toLoad: mine((o) => o.driverId === u.id && o.status === "ready"),
      onRoad: mine((o) => o.driverId === u.id && o.status === "dispatched"),
    };
  });
}
