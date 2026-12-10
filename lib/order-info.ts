// Extra information shown when a box on the order page is tapped. Pure: reads the database, no I/O.
import type { Db, Order, OrderLine, OrderStatus } from "./types";
import { effectiveLines, STATUS_LABEL, stockRows } from "./engine";
import { offersFor, rankOffers, userName } from "./views";
import { ROLE_LABEL } from "./auth-labels";
import { when, dateOnly } from "./format";
import type { StepInfo } from "@/components/StepBar";

const WHAT_NEXT: Record<string, (o: Order, supplier: string) => string> = {
  submitted: () => "The order is sent straight into the supplier's system.",
  accepted: (_, s) => `The counter at ${s} accepts it so you know it's been seen — usually within 30 minutes in opening hours (orders waiting longer are flagged red to them).`,
  picking: () => "The yard picks every line against a checklist. A short line needs a reason; any swap needs your approval first.",
  ready: (o) => (o.fulfilment === "collect" ? "Everything is put aside at the yard, ready for you to collect." : "Everything is picked and waiting to be loaded on the van."),
  dispatched: () => "The driver loads it and leaves — you get a notice.",
  delivered: () => "The driver records who received it and takes a photo. Then you check it in on site.",
  collected: () => "Handed over at the counter.",
};
const WHO: Record<string, string> = { accepted: "Counter / manager", picking: "Yard", ready: "Yard", dispatched: "Driver", delivered: "Driver", collected: "Counter" };

export function stepInfos(db: Db, o: Order, steps: readonly OrderStatus[]): StepInfo[] {
  const supplier = db.orgs.find((x) => x.id === o.supplierId)?.short ?? "the supplier";
  const at = steps.indexOf(o.status as OrderStatus);
  return steps.map((s, i) => {
    const ev = [...o.events].reverse().find((e) => e.kind === s);
    const state: StepInfo["state"] = i < at ? "done" : i === at ? "current" : "todo";
    const lines: string[] = [];
    if (state !== "todo") {
      if (ev) lines.push(`${when(ev.at)} by ${userName(db, ev.by)}`, ev.text);
      if (s === "submitted") lines.push(`Channel: ${o.channel === "app" ? "placed in the app" : `${o.channel} order logged by the counter`}`);
      if (s === "picking" || s === "ready") {
        const picked = o.lines.filter((l) => l.picked !== undefined).length;
        lines.push(`${picked} of ${o.lines.length} lines ticked on the pick list`);
        const pickers = [...new Set(o.lines.map((l) => l.pickedBy).filter(Boolean) as string[])].map((u) => userName(db, u));
        if (pickers.length) lines.push(`Picked by ${pickers.join(", ")}`);
        for (const l of o.lines) if (l.shortReason) lines.push(`Short: ${l.sku} — ${l.shortReason}`);
      }
      if (s === "dispatched" && o.van) lines.push(`On ${o.van}`);
      if ((s === "delivered" || s === "collected") && o.podName) lines.push(`Received by ${o.podName}${o.podPhoto ? " — photo on file" : ""}`);
      if ((s === "delivered" || s === "collected") && o.receipt) lines.push(o.receipt.allGood ? `Checked in on site ${when(o.receipt.at)}: all correct` : `Problem reported ${when(o.receipt.at)}: ${o.receipt.note ?? ""}`);
    } else {
      lines.push(WHAT_NEXT[s]?.(o, supplier) ?? "");
      if (WHO[s]) lines.push(`Who does it: ${WHO[s]} at ${supplier}`);
      if (s === "dispatched" || s === "delivered") lines.push(`Needed ${dateOnly(o.neededBy)} (${o.window === "am" ? "morning" : o.window === "pm" ? "afternoon" : "any time"})`);
    }
    const headline = state === "done" ? (ev ? `done ${when(ev.at)}` : "done") : state === "current" ? (ev ? `since ${when(ev.at)}` : "now") : "not yet";
    return { key: s, label: STATUS_LABEL[s], state, headline, lines: lines.filter(Boolean) };
  });
}

export type ItemInfo = {
  price: number; lineTotal: number; unit: string; category: string;
  supplierStock?: { inYard: number; reserved: number; left: number; onOrder: number; drafted: number; bay: string; reorderAt: number; perDay: number };
  leftHere?: number;
  elsewhere?: { name: string; price: number; left: number; miles: number | null; trusted: boolean }[];
  history: { id: string; date: string; qty: number; supplier: string }[];
};

/** Everything worth knowing about one line, from the viewer's side. */
export function itemInfo(db: Db, o: Order, l: OrderLine, side: "roofer" | "supplier", now: number): ItemInfo {
  const p = db.products.find((x) => x.supplierId === o.supplierId && x.sku === l.sku);
  const price = p?.price ?? 0;
  const lineTotal = effectiveLines(l).reduce((s, e) => s + (db.products.find((x) => x.supplierId === o.supplierId && x.sku === e.sku)?.price ?? 0) * e.qty, 0);
  const row = stockRows(db, o.supplierId, now).find((r) => r.product.sku === l.sku);
  const history = db.orders
    .filter((x) => x.rooferId === o.rooferId && x.id !== o.id && x.status !== "cancelled" && x.lines.some((y) => y.sku === l.sku))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4)
    .map((x) => ({ id: x.id, date: x.createdAt.slice(0, 10), qty: x.lines.filter((y) => y.sku === l.sku).reduce((s, y) => s + y.qty, 0), supplier: db.orgs.find((g) => g.id === x.supplierId)?.short ?? x.supplierId }));
  const info: ItemInfo = { price, lineTotal, unit: p?.unit ?? "", category: p?.category ?? "", history };
  if (side === "supplier" && row) info.supplierStock = { inYard: row.onHand, reserved: row.reserved, left: row.available, onOrder: row.onOrder, drafted: row.drafted, bay: row.product.location, reorderAt: row.reorderPoint, perDay: row.perDay };
  if (side === "roofer") {
    info.leftHere = Math.max(0, row?.available ?? 0);
    const roofer = db.orgs.find((x) => x.id === o.rooferId);
    if (roofer) info.elsewhere = rankOffers((offersFor(db, roofer, now).get(l.sku) ?? []).filter((x) => x.supplierId !== o.supplierId), l.qty).slice(0, 3).map((x) => ({ name: x.short, price: x.price, left: x.left, miles: x.miles, trusted: x.trusted }));
  }
  return info;
}

export const placedBy = (db: Db, o: Order) => {
  const u = db.users.find((x) => x.id === o.placedBy);
  const org = u && db.orgs.find((x) => x.id === u.orgId);
  return { name: u?.name ?? o.placedBy, role: u ? ROLE_LABEL[u.role] : "", company: org?.name.replace(" (demo)", "") ?? "" };
};
