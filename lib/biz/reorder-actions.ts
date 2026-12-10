"use server";
// "Order again": one tap from anywhere low stock shows. The manager's tap orders it from the manufacturer straight away;
// counter / yard staff send it to the manager as a draft to approve (it then shows in their to-do pop-up).
import { act, fail, no, notify, type Result } from "../act";
import { roundUpTo } from "../engine";
import { dateOnly } from "../format";
import { manufacturerOf } from "./manufacturers";

export async function orderAgain(lines: { sku: string; qty: number }[]): Promise<Result> {
  if (!Array.isArray(lines) || !lines.length || lines.length > 60) return fail("Nothing to order.");
  if (lines.some((l) => typeof l?.sku !== "string" || !Number.isInteger(l.qty) || l.qty <= 0 || l.qty > 1e6)) return fail("Enter whole numbers.");
  let summary = "";
  const r = await act((db, { user, org }, now) => {
    if (org.kind !== "supplier" || !["manager", "counter", "yard"].includes(user.role)) no("Only the yard team can reorder stock.");
    const manager = user.role === "manager";
    // Add up repeated items first, then round each to the manufacturer's pack once
    const totals = new Map<string, number>();
    for (const l of lines) totals.set(l.sku, (totals.get(l.sku) ?? 0) + l.qty);
    const byVendor = new Map<string, { sku: string; qty: number }[]>();
    for (const [sku, raw] of totals) {
      const p = db.products.find((x) => x.sku === sku && x.supplierId === org.id && x.active) ?? no("Unknown product.");
      const qty = roundUpTo(raw, p.restockPack);
      if (qty > 1e6) no("That's more than one order can take.");
      byVendor.set(p.vendor, [...(byVendor.get(p.vendor) ?? []), { sku, qty }]);
    }
    const made: string[] = [];
    for (const [vendor, ls] of byVendor) {
      const lead = Math.max(...ls.map((l) => db.products.find((p) => p.sku === l.sku && p.supplierId === org.id)!.leadDays));
      const expectedAt = new Date(Date.parse(now) + lead * 86_400_000).toISOString().slice(0, 10);
      // Don't double-order: reduce the system's own auto-drafted purchase orders by what's just been ordered
      // (drafts staff asked for are left for the manager to decide)
      if (manager) for (const d of db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "draft" && p.auto && p.vendor === vendor)) {
        d.lines = d.lines.map((x) => { const got = ls.find((l) => l.sku === x.sku)?.qty ?? 0; return { ...x, qty: Math.max(0, x.qty - got) }; }).filter((x) => x.qty > 0);
        if (!d.lines.length) d.status = "cancelled";
      }
      // Staff asking twice: add to the request already waiting for the manager instead of making a second one
      const waiting = !manager ? db.purchaseOrders.find((p) => p.supplierId === org.id && p.status === "draft" && !p.auto && p.vendor === vendor) : undefined;
      if (waiting) {
        for (const l of ls) { const x = waiting.lines.find((w) => w.sku === l.sku); if (x) x.qty = Math.max(x.qty, l.qty); else waiting.lines.push(l); }
        made.push(`added to ${waiting.id}, waiting for the manager`);
        notify(db, org.id, `${user.name} updated the reorder request ${waiting.id} for ${manufacturerOf(vendor)?.name ?? vendor} — approve & order`, "/s/reorder", "action", ["manager"]);
        continue;
      }
      const id = `PO-${++db.counters.po}`;
      db.purchaseOrders.push({ id, supplierId: org.id, vendor, lines: ls, status: manager ? "sent" : "draft", stage: manager ? "ordered" : undefined, createdAt: now, expectedAt, by: user.id });
      const maker = manufacturerOf(vendor)?.name ?? vendor;
      const what = ls.map((l) => { const p = db.products.find((x) => x.sku === l.sku && x.supplierId === org.id); return `${l.qty.toLocaleString("en-GB")} ${p?.unit ?? ""} ${p?.name ?? l.sku}`; }).join(", ");
      if (manager) {
        made.push(`${id} to ${maker}, due ${dateOnly(expectedAt)}`);
        notify(db, org.id, `${id} ordered from ${maker}: ${what} — due ${dateOnly(expectedAt)}`, "/s/deliveries#in", "info", ["manager", "counter", "yard"]);
      } else {
        made.push(`${id} sent to the manager to approve`);
        notify(db, org.id, `${user.name} asks to reorder from ${maker}: ${what} — approve & order`, "/s/reorder", "action", ["manager"]);
      }
    }
    summary = made.join(" · ");
  });
  return r.ok ? { ok: true, id: summary } : r;
}
