// Morning notifications: every "needs attention" item becomes a bell notification for the right people, once.
import type { Db, Role } from "../types";
import { supplierAlerts } from "./supplier-alerts";
import { safetyAlerts } from "./safety";
import { fleetAlerts } from "./fleet";
import { outsideAlerts } from "./outside";
import { moneyAlerts } from "./money";
import { profitAlerts } from "./profit";
import { ymd } from "../format";
import { siteAlerts } from "./sitematerials";

const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h.toString(36); };

export function notifyAlerts(db: Db, now: number): number {
  const day = ymd(now);
  let added = 0;
  const push = (orgId: string, a: { text: string; href: string; level: "info" | "action" | "warning"; roles?: Role[] }) => {
    const id = `na_${orgId}_${day}_${hash(a.href + a.text.replace(/[\d£,.]+/g, "#"))}`; // amounts changing in the day don't re-notify
    if (db.notifications.some((n) => n.id === id)) return;
    db.notifications.unshift({ id, at: new Date(now).toISOString(), orgId, roles: a.roles, text: a.text, href: a.href, level: a.level, readBy: [] });
    added++;
  };
  for (const o of db.orgs) {
    if (o.kind === "supplier") for (const a of supplierAlerts(db, o.id, now)) push(o.id, a);
    if (o.kind === "roofer") {
      // Job-site safety goes to everyone; paperwork about cards, insurance and hire is for the owner / office.
      for (const a of safetyAlerts(db, o.id, now)) push(o.id, { ...a, level: a.level as "warning", roles: /^\/r\/(team|hire)/.test(a.href) ? ["owner"] : undefined });
      for (const a of [...moneyAlerts(db, o.id, now), ...profitAlerts(db, o.id, now)]) push(o.id, { ...a, level: a.level as "warning", roles: ["owner"] }); // money is the owner's only
      for (const a of siteAlerts(db, o, now)) push(o.id, { text: a.text, href: a.href, level: a.level, roles: ["owner", "office"] });
      for (const a of fleetAlerts(db, o.id, now)) push(o.id, { ...a, roles: ["owner", "office"] }); // vans, fines, drivers' licences
      for (const a of outsideAlerts(db, o.id, now)) push(o.id, { ...a, roles: ["owner", "office"] }); // orders to suppliers not on the network
    }
  }
  // keep each company's list tidy: newest 300
  const byOrg = new Map<string, number>();
  db.notifications = db.notifications.filter((n) => { const c = (byOrg.get(n.orgId) ?? 0) + 1; byOrg.set(n.orgId, c); return c <= 300; });
  return added;
}
