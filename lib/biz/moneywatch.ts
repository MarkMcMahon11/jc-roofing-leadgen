// Money watch: automatic checks on every order and delivery so no money slips away without the owner seeing it.
// Each finding stays on the owner's list until they verify it ("Verified ✓") or mark it to look into. Rules only —
// no guessing: big or repeat staff orders held for approval, short deliveries (credit due), pricier swaps, jobs where
// materials cost more than the quote, and (for suppliers) stock written off or orders sent out short.
import type { Db, Org } from "../types";
import { materialsCost } from "./common";
import { lineTotal } from "../engine";

export type Finding = {
  key: string; kind: "held" | "short" | "swap" | "loss" | "writeoff" | "shortpick";
  title: string; detail: string; amount?: number; href: string; at: string;
  heldId?: string; verdict?: "investigate";
};

const DAY = 86_400_000;
const price = (db: Db, supplierId: string, sku: string) => db.products.find((p) => p.supplierId === supplierId && p.sku === sku)?.price ?? 0;
const name = (db: Db, supplierId: string, sku: string) => db.products.find((p) => p.supplierId === supplierId && p.sku === sku)?.name ?? sku;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Everything waiting for the owner (roofer owner or supplier manager). Verified ones drop off; "look into it" stay flagged. */
export function moneyWatch(db: Db, org: Org, now: number): Finding[] {
  const out: Finding[] = [];
  const recent = (iso?: string) => !!iso && now - Date.parse(iso) < 30 * DAY;
  const short = (id: string) => db.orgs.find((o) => o.id === id)?.short ?? id;
  const who = (id: string) => db.users.find((u) => u.id === id)?.name ?? "someone";

  if (org.kind === "roofer") {
    for (const h of db.heldOrders.filter((x) => x.rooferId === org.id && x.status === "waiting"))
      out.push({ key: `held|${h.id}`, kind: "held", heldId: h.id, at: h.at, amount: r2(h.order.lines.reduce((t, l) => t + price(db, h.supplierId, l.sku) * l.qty, 0)), href: "/r/money/watch", // today's prices
        title: `${who(h.by)} wants to order from ${short(h.supplierId)} — ${h.order.jobRef}`,
        detail: `${h.reasons.join(" · ")}. ${h.order.lines.length} item${h.order.lines.length === 1 ? "" : "s"}, needed ${h.order.neededBy}. The supplier won't see it until you approve.` });
    for (const o of db.orders.filter((x) => x.rooferId === org.id && (x.status === "delivered" || x.status === "collected") && x.receipt && recent(x.receipt.at))) {
      let missing = 0;
      const lines: string[] = [];
      for (const l of o.lines) {
        const got = l.received ?? lineTotal(l), sent = lineTotal(l); // what should have arrived (picked + agreed swap)
        if (got < sent) {
          // price the gap at the swap item's price first (it was the top-up), then the original's
          const gap = sent - got, swapQty = l.sub?.status === "approved" ? Math.min(gap, l.sub.qty) : 0;
          missing += swapQty * price(db, o.supplierId, l.sub?.sku ?? l.sku) + (gap - swapQty) * price(db, o.supplierId, l.sku);
          lines.push(`${gap} × ${name(db, o.supplierId, l.sku)}`);
        }
      }
      if (missing > 0.5) out.push({ key: `short|${o.id}`, kind: "short", at: o.receipt!.at, amount: r2(missing), href: `/r/orders/${o.id}`,
        title: `${o.id} arrived short — ask ${short(o.supplierId)} for a credit`, detail: `Missing: ${lines.join(", ")}. Check the supplier's invoice only charges for what arrived.` });
    }
    for (const o of db.orders.filter((x) => x.rooferId === org.id && x.status !== "cancelled" && recent(x.updatedAt))) {
      for (const l of o.lines) {
        if (l.sub?.status !== "approved") continue;
        const was = price(db, o.supplierId, l.sku) * Math.max(0, l.qty - (l.picked ?? 0));
        const now2 = price(db, o.supplierId, l.sub.sku) * l.sub.qty;
        if (now2 - was > 10) out.push({ key: `swap|${o.id}|${l.sku}`, kind: "swap", at: o.updatedAt, amount: r2(now2 - was), href: `/r/orders/${o.id}`,
          title: `A swap on ${o.id} costs more`, detail: `${name(db, o.supplierId, l.sku)} was swapped for ${l.sub.qty} × ${name(db, o.supplierId, l.sub.sku)} — about £${r2(now2 - was).toLocaleString("en-GB")} more than planned.` });
      }
    }
    for (const j of db.jobs.filter((x) => x.rooferId === org.id && x.quoteValue > 0 && x.status !== "cancelled")) {
      const cost = materialsCost(db, j);
      if (cost > j.quoteValue) out.push({ key: `loss|${j.id}`, kind: "loss", at: j.createdAt, amount: r2(cost - j.quoteValue), href: `/r/jobs/${j.id}`,
        title: `${j.ref}: materials cost more than the quote`, detail: `Materials £${r2(cost).toLocaleString("en-GB")} against a quote of £${j.quoteValue.toLocaleString("en-GB")} — check the quote or the orders before more goes out.` });
    }
  }

  if (org.kind === "supplier") {
    for (const m of db.movements.filter((x) => x.supplierId === org.id && x.kind === "adjust" && x.qty < 0 && recent(x.at))) {
      const value = -m.qty * price(db, org.id, m.sku);
      if (value >= 100) out.push({ key: `writeoff|${m.id}`, kind: "writeoff", at: m.at, amount: r2(value), href: `/s/stock/${encodeURIComponent(m.sku)}`,
        title: `${-m.qty} × ${name(db, org.id, m.sku)} written off`, detail: `By ${who(m.by)}${m.note ? ` — “${m.note}”` : ""}. Value at selling price. Make sure it's damaged / lost stock and not a missed sale.` });
    }
    for (const o of db.orders.filter((x) => x.supplierId === org.id && (x.status === "delivered" || x.status === "collected" || x.status === "dispatched") && recent(x.updatedAt))) {
      const gaps = o.lines.filter((l) => l.picked !== undefined && l.picked < l.qty && l.sub?.status !== "approved");
      if (!gaps.length) continue;
      const value = gaps.reduce((s, l) => s + (l.qty - (l.picked ?? 0)) * price(db, org.id, l.sku), 0);
      if (value > 0.5) out.push({ key: `shortpick|${o.id}`, kind: "shortpick", at: o.updatedAt, amount: r2(value), href: `/s/orders/${o.id}`,
        title: `${o.id} went out short to ${short(o.rooferId)}`, detail: `${gaps.map((l) => `${l.qty - (l.picked ?? 0)} × ${name(db, org.id, l.sku)}`).join(", ")} not sent — invoice only what left the yard.` });
    }
  }

  const checks = new Map(db.moneyChecks.filter((c) => c.orgId === org.id).map((c) => [c.key, c]));
  return out
    .filter((f) => checks.get(f.key)?.verdict !== "ok")
    .map((f) => (checks.get(f.key)?.verdict === "investigate" ? { ...f, verdict: "investigate" as const } : f))
    .sort((a, b) => Number(b.kind === "held") - Number(a.kind === "held") || b.at.localeCompare(a.at));
}
