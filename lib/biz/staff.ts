// Named supplier staff: every merchant has a manager, counter, two yard pickers and two drivers with real-looking
// (fictional demo) names, so the manager can see who is picking and who is driving each order.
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

/** Give every supplier its named team (renames the old generic accounts, adds the second picker and driver). Mutates db. */
export function ensureStaff(db: Db) {
  const taken = new Set(db.users.map((u) => u.name));
  for (const org of db.orgs.filter((o) => o.kind === "supplier")) {
    for (const { slot, role } of SUPPLIER_SLOTS) {
      const id = staffUserId(org.id, slot);
      const u = db.users.find((x) => x.id === id);
      if (u) { if (GENERIC.has(u.name)) { u.name = nameFor(org.id, slot, taken); taken.add(u.name); } continue; }
      const name = nameFor(org.id, slot, taken);
      taken.add(name);
      db.users.push({ id, orgId: org.id, name, role });
    }
    // Orders already moving with nobody named on them: say who (whoever moved it, else share between the two)
    for (const o of db.orders) {
      if (o.supplierId !== org.id) continue;
      const by = (kind: string) => [...o.events].reverse().find((e) => e.kind === kind)?.by;
      const pickOne = (slot1: string, slot2: string, who?: string) => {
        const u = who ? db.users.find((x) => x.id === who && x.orgId === org.id) : undefined;
        return u?.id ?? staffUserId(org.id, hash(o.id) % 2 ? slot2 : slot1);
      };
      if (!o.pickerId && ["picking", "ready", "dispatched"].includes(o.status)) o.pickerId = pickOne("yard", "yard2", by("picking"));
      if (!o.driverId && o.status === "dispatched" && o.fulfilment === "delivery") o.driverId = pickOne("driver", "driver2", by("dispatched"));
    }
  }
}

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
