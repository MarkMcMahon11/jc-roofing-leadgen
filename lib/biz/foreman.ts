// "Ask Foreman": plain-English questions about your own business, answered from the app's live figures.
// Pure functions (no I/O): the server action calls foremanAnswer first; only a question it doesn't recognise goes to
// Claude (when ANTHROPIC_API_KEY is set), with foremanFacts as the only thing Claude may answer from.
// Money stays with the people who see money elsewhere in the app: supplier manager and roofer owner.
import type { Db, Org, User } from "../types";
import { OPEN, stockRows } from "../engine";
import { salesSummary } from "../sales";
import { ago, gbp, num, TZ, units, ymd } from "../format";
import { seesMoney } from "./common";
import { teamToday } from "./staff";
import { tasksFor } from "../urgent";
import { invoiceState, invoiceTotal } from "./money";

export type ForemanAnswer = {
  text: string; // plain sentences; **bold** marks the key figures
  figure?: { label: string; value: string; note?: string };
  bars?: { label: string; value: number; display: string }[];
  links?: { href: string; label: string }[];
  source: "app" | "ai";
};

const DAY = 86_400_000;
const STOP = new Set(["what", "whats", "have", "does", "many", "much", "left", "stock", "yard", "there", "they", "them", "with", "from", "that", "this", "your", "ours", "about", "which", "where", "when", "will", "would", "could", "should", "today", "week", "month", "still", "any", "some", "please", "tell", "show", "give", "need", "have"]);
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const dayShort = (d: string, short: boolean) => (short ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: TZ }) : String(Number(d.slice(8, 10))));
const ownerOnly = (what: string) => `${what} is for the owner or manager only, so I can't show it to you.`;

/** "today", "this week", "this month" (to date), otherwise the last 30 days. */
function period(q: string, now: number) {
  if (/\btoday\b/.test(q)) return { days: 1, label: "today" };
  if (/\bweek\b/.test(q)) return { days: 7, label: "in the last 7 days" };
  if (/\bmonth\b/.test(q)) return { days: Number(ymd(now).slice(8, 10)), label: "this month" };
  return { days: 30, label: "in the last 30 days" };
}

/** Starter questions for this person (only ones they're allowed an answer to). */
export function foremanSuggestions(org: Org, user: User): string[] {
  const money = seesMoney(user.role);
  if (org.kind === "supplier") {
    return money
      ? ["What needs me today?", "How much have we sold this week?", "Which orders are waiting?", "What's running low?", "Which lorries are coming in?", "Who's on what?", "Who's our biggest customer?"]
      : ["What needs me today?", "Which orders are waiting?", "What's going out on the vans?", "What's running low?", "How many Welsh slates do we have?"];
  }
  const office = user.role === "owner" || user.role === "office";
  return [
    "What needs me today?",
    ...(money ? ["What did we book this month?", "Who owes us money?"] : []),
    ...(office ? ["How many quotes are out?", "Any new enquiries?"] : []),
    "What jobs are on this week?",
    "What materials are on the way?",
    ...(money ? ["What have we spent on materials this month?"] : []),
  ];
}

/** The answer from the app's own figures, or null if the question isn't one Foreman recognises. */
export function foremanAnswer(db: Db, org: Org, user: User, question: string, now: number): ForemanAnswer | null {
  const q = question.toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim();
  if (!q) return null;
  const A = (text: string, extra: Omit<ForemanAnswer, "text" | "source"> = {}): ForemanAnswer => ({ text, source: "app", ...extra });
  const money = seesMoney(user.role);
  const base = org.kind === "supplier" ? "/s" : "/r";

  if (/^(help|hi|hello|hey)\b|what can (you|i) (do|ask)/.test(q)) {
    return A(`Ask me about your ${org.kind === "supplier" ? "orders, deliveries, stock, lorries coming in, your team" : "jobs, quotes, enquiries, materials on the way, your crew"}${money ? " and money" : ""}. Try one of the questions below.`);
  }

  // What needs me — the same list the app's reminders use
  if (/(needs? me|waiting on me|to ?do|urgent|priorit|should i (do|start)|first thing|whats next)/.test(q)) {
    const tasks = tasksFor(db, user, org).sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
    if (!tasks.length) return A("Nothing is waiting on you right now. **All clear.**");
    const late = tasks.filter((t) => t.dueAt !== undefined && t.dueAt <= now).length;
    return A(`**${plural(tasks.length, "thing")}** ${tasks.length === 1 ? "needs" : "need"} you${late ? `, **${late} already late**` : ""}. First: ${tasks[0].next} (${tasks[0].label}).`, {
      links: tasks.slice(0, 4).map((t) => ({ href: t.href, label: `${t.next} · ${t.label}` })),
    });
  }

  // Problems on deliveries
  if (/(problem|issue|complain|damag|crack|broken|wrong)/.test(q)) {
    const mine = db.orders.filter((o) => o.issue?.open && (org.kind === "supplier" ? o.supplierId === org.id : o.rooferId === org.id));
    if (!mine.length) return A("No problems open on any order. **All clear.**");
    return A(`**${plural(mine.length, "problem")}** open: ${list(mine.slice(0, 3).map((o) => `${o.id} (${o.issue!.text})`))}.`, {
      links: mine.slice(0, 3).map((o) => ({ href: `${base}/orders/${o.id}`, label: `Open ${o.id}` })),
    });
  }

  return org.kind === "supplier" ? supplierAnswer(db, org, user, q, now, A) : org.kind === "roofer" ? rooferAnswer(db, org, user, q, now, A) : null;
}

type Make = (text: string, extra?: Omit<ForemanAnswer, "text" | "source">) => ForemanAnswer;

function supplierAnswer(db: Db, org: Org, user: User, q: string, now: number, A: Make): ForemanAnswer | null {
  const money = seesMoney(user.role);
  const mine = db.orders.filter((o) => o.supplierId === org.id);
  const name = (id: string) => db.orgs.find((o) => o.id === id)?.short ?? id;

  if (/(low|running out|run out|out of stock|reorder|re-order|restock|short of|need to order|buy in)/.test(q)) {
    const rows = stockRows(db, org.id, now).filter((r) => r.status !== "ok").sort((a, b) => (a.status === "out" ? 0 : 1) - (b.status === "out" ? 0 : 1) || (a.coverDays ?? 0) - (b.coverDays ?? 0));
    if (!rows.length) return A("Nothing is low. **Every item is above its reorder point.**");
    const out = rows.filter((r) => r.status === "out").length;
    return A(`**${plural(rows.length, "item")}** ${rows.length === 1 ? "is" : "are"} low${out ? `, **${out} out of stock**` : ""}: ${list(rows.slice(0, 4).map((r) => `${r.product.name} (${units(r.available, r.product.unit)} free)`))}.`, {
      bars: rows.slice(0, 6).map((r) => ({ label: r.product.sku, value: Math.max(0, r.available), display: `${num(r.available)} free` })),
      links: [{ href: user.role === "manager" ? "/s/reorder" : "/s/stock", label: user.role === "manager" ? "Open Reorder" : "Open Yard stock" }],
    });
  }

  if (/(lorr|incoming|arriv|manufacturer|coming in|delivery from|purchase order|\bpos?\b|supplier)/.test(q)) {
    const pos = db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "sent");
    if (!pos.length) return A("No deliveries are coming in from manufacturers right now.");
    const road = pos.filter((p) => p.stage === "on_the_way");
    const today = pos.filter((p) => p.expectedAt === ymd(now));
    return A(`**${plural(road.length, "lorry", "lorries")}** on the road${today.length ? `, **${today.length} due today**` : ""}: ${list(road.slice(0, 4).map((p) => p.vendor))}. ${plural(pos.length - road.length, "more order")} confirmed or just placed.`, {
      links: [{ href: "/s/manufacturers", label: "Open Manufacturers" }],
    });
  }

  if (/(van|driver|on the road|out today|going out|dispatch|deliver)/.test(q)) {
    const onRoad = mine.filter((o) => o.status === "dispatched");
    const toLoad = mine.filter((o) => o.status === "ready" && o.fulfilment === "delivery");
    const collect = mine.filter((o) => o.status === "ready" && o.fulfilment === "collect");
    return A(`**${plural(onRoad.length, "delivery", "deliveries")}** out on the vans${onRoad.length ? ` (${list(onRoad.slice(0, 3).map((o) => `${o.id} to ${name(o.rooferId)}`))})` : ""}. ${plural(toLoad.length, "order")} ready to load and ${plural(collect.length, "order")} waiting to be collected.`, {
      links: [{ href: "/s/deliveries", label: "Open Deliveries" }],
    });
  }

  if (/(customer|roofer|biggest|best customer|who buys|top buyer)/.test(q)) {
    if (!money) return A(ownerOnly("Who spends what"));
    const s = salesSummary(db, 30, { supplierId: org.id }, now);
    if (!s.byRoofer.length) return A("No sales to any roofing company in the last 30 days.");
    return A(`Your biggest customer in the last 30 days is **${s.byRoofer[0].name}** at **${gbp(s.byRoofer[0].value)}**.`, {
      bars: s.byRoofer.slice(0, 5).map((r) => ({ label: r.name.replace(/ \(demo\)$/, ""), value: r.value, display: gbp(r.value) })),
      links: [{ href: "/s/sales", label: "Open Sales" }],
    });
  }

  if (/(team|staff|who.?s on|who is|busy|free|picker|picking|leroy|rab|josh|chris)/.test(q)) {
    const team = teamToday(db, org.id);
    if (!team.length) return A("There's nobody on your team list yet. Add staff from Team today on the dashboard.");
    const line = (m: (typeof team)[number]) => {
      const first = m.name.split(" ")[0];
      if (m.onRoad.length) return `${first} is out with ${list(m.onRoad.map((o) => o.id))}`;
      if (m.picking.length) return `${first} is picking ${list(m.picking.map((o) => o.id))}`;
      if (m.toPick.length || m.toLoad.length) return `${first} has ${list([...m.toPick, ...m.toLoad].map((o) => o.id))} next`;
      return `${first} is free`;
    };
    return A(`${team.map(line).join(". ")}.`, { links: [{ href: "/s", label: "Open Team today" }] });
  }

  if (/(order|accept|waiting|picking|ready|queue)/.test(q)) {
    const count = (s: string) => mine.filter((o) => o.status === s).length;
    const fresh = mine.filter((o) => o.status === "submitted");
    return A(`**${plural(fresh.length, "new order")}** waiting to be accepted${fresh.length ? ` (${list(fresh.slice(0, 3).map((o) => `${o.id} from ${name(o.rooferId)}`))})` : ""}. ${num(count("accepted"))} accepted, ${num(count("picking"))} being picked, ${num(count("ready"))} ready and ${num(count("dispatched"))} on the vans.`, {
      bars: [["New", "submitted"], ["Accepted", "accepted"], ["Picking", "picking"], ["Ready", "ready"], ["On the van", "dispatched"]].map(([label, s]) => ({ label, value: count(s), display: num(count(s)) })),
      links: [{ href: "/s/orders", label: "Open Orders" }],
    });
  }

  if (/(best sell|top item|top product|selling|popular|sells? most|most sold)/.test(q)) {
    const s = salesSummary(db, 30, { supplierId: org.id }, now);
    if (!s.topItems.length) return A("Nothing has gone out of the yard in the last 30 days.");
    const top = s.topItems.slice(0, 5);
    return A(`Your best seller in the last 30 days is **${top[0].name}**: ${num(top[0].qty)} out of the yard${money ? `, **${gbp(top[0].value)}**` : ""}.`, {
      bars: top.map((t) => ({ label: t.name.split(/[,(]/)[0].slice(0, 18), value: money ? t.value : t.qty, display: money ? gbp(t.value) : num(t.qty) })),
    });
  }

  if (/(sale|sold|revenue|turnover|takings|made|money|earn|£|income)/.test(q)) {
    if (!money) return A(ownerOnly("Sales"));
    const p = period(q, now);
    const s = salesSummary(db, p.days, { supplierId: org.id }, now);
    const shown = s.daily.slice(-Math.min(p.days, 14));
    return A(`You've sold **${gbp(s.total)}** ${p.label}, across **${plural(s.orders, "order")}**.${s.byRoofer[0] ? ` Biggest customer: ${s.byRoofer[0].name.replace(/ \(demo\)$/, "")}.` : ""}`, {
      figure: { label: `Sales ${p.label}`, value: gbp(s.total), note: plural(s.orders, "order") },
      bars: p.days > 1 ? shown.map((d) => ({ label: dayShort(d.day, shown.length <= 7), value: d.value, display: gbp(d.value) })) : undefined,
      links: [{ href: "/s/sales", label: "Open Sales" }],
    });
  }

  // A product by name: "how many Welsh slates do we have?"
  const words = q.split(/[^a-z0-9×]+/).filter((w) => w.length >= 4 && !STOP.has(w)).map((w) => w.replace(/(es|s)$/, ""));
  if (words.length) {
    const rows = stockRows(db, org.id, now);
    const scored = rows.map((r) => ({ r, score: words.filter((w) => r.product.name.toLowerCase().includes(w) || r.product.category.toLowerCase().includes(w)).length })).filter((x) => x.score > 0);
    const best = Math.max(0, ...scored.map((x) => x.score));
    const hits = scored.filter((x) => x.score === best).slice(0, 3).map((x) => x.r);
    if (hits.length) {
      return A(hits.map((r) => `**${r.product.name}**: ${units(r.onHand, r.product.unit)} in the yard, ${num(r.available)} free after orders (${r.product.location})`).join(". ") + ".", {
        links: hits.map((r) => ({ href: `/s/stock/${encodeURIComponent(r.product.sku)}`, label: `Open ${r.product.sku}` })),
      });
    }
  }
  return null;
}

function rooferAnswer(db: Db, org: Org, user: User, q: string, now: number, A: Make): ForemanAnswer | null {
  const money = seesMoney(user.role);
  const office = user.role === "owner" || user.role === "office";
  const jobs = db.jobs.filter((j) => j.rooferId === org.id);
  const today = ymd(now);
  const name = (id: string) => db.orgs.find((o) => o.id === id)?.short ?? id;

  if (/(owe|unpaid|overdue|invoice|paid|debt|chase|outstanding)/.test(q)) {
    if (!money) return A(ownerOnly("Money"));
    const open = db.invoices.filter((i) => i.rooferId === org.id && !i.paidAt);
    if (!open.length) return A("Every invoice is paid. **Nobody owes you money.**");
    const late = open.filter((i) => invoiceState(i, now).kind === "overdue");
    const total = open.reduce((s, i) => s + invoiceTotal(i), 0);
    const lateTotal = late.reduce((s, i) => s + invoiceTotal(i), 0);
    return A(`**${gbp(total)}** is owed on ${plural(open.length, "invoice")}${late.length ? `, **${gbp(lateTotal)} of it overdue** on ${plural(late.length, "invoice")}` : ""}.`, {
      figure: { label: "Owed to you", value: gbp(total), note: late.length ? `${gbp(lateTotal)} overdue` : "none overdue" },
      links: [{ href: "/r/money", label: "Open Money" }],
    });
  }

  if (/(spend|spent|cost|bought|materials? bill)/.test(q)) {
    if (!money) return A(ownerOnly("Spend"));
    const p = period(q, now);
    const s = salesSummary(db, p.days, { rooferId: org.id }, now);
    return A(`You've spent **${gbp(s.total)}** on materials ${p.label}, across ${plural(s.orders, "order")}.`, {
      figure: { label: `Materials ${p.label}`, value: gbp(s.total), note: plural(s.orders, "order") },
      bars: s.byCat.slice(0, 5).map((c) => ({ label: c.name.split(" ")[0], value: c.value, display: gbp(c.value) })),
      links: [{ href: "/r/spend", label: "Open Spend" }],
    });
  }

  if (/(enquir|lead|request|homeowner|new customer|new work)/.test(q)) {
    if (!office) return A("Enquiries are for the owner and office.");
    const reqs = db.serviceRequests.filter((r) => r.status === "open" && r.offers.some((o) => o.rooferId === org.id && o.status === "sent"));
    if (!reqs.length) return A("No new enquiries waiting for an answer.");
    const who = (id: string) => db.homeowners.find((h) => h.id === id)?.name.replace(/ \(demo\)$/, "") ?? "A homeowner";
    return A(`**${plural(reqs.length, "enquiry", "enquiries")}** waiting for your answer: ${list(reqs.slice(0, 3).map((r) => `${who(r.homeownerId)} (${r.kind === "emergency" ? "emergency" : "quote"}, ${r.town}, ${ago(r.createdAt, now)})`))}.`, {
      links: [{ href: "/r/enquiries", label: "Open Enquiries" }],
    });
  }

  if (/(quote|pipeline|offer|expir)/.test(q)) {
    if (!office) return A("Quotes are for the owner and office.");
    const quoted = jobs.filter((j) => j.status === "quoted").sort((a, b) => b.quoteValue - a.quoteValue);
    if (!quoted.length) return A("No quotes are out at the moment.");
    const total = quoted.reduce((s, j) => s + j.quoteValue, 0);
    return A(`**${plural(quoted.length, "quote")}** ${quoted.length === 1 ? "is" : "are"} out${money ? `, worth **${gbp(total)}**. Biggest: ${quoted[0].ref} ${quoted[0].title}, ${gbp(quoted[0].quoteValue)}` : ""}.`, {
      figure: money ? { label: "Quotes out", value: gbp(total), note: plural(quoted.length, "quote") } : undefined,
      bars: money ? quoted.slice(0, 5).map((j) => ({ label: j.ref, value: j.quoteValue, display: gbp(j.quoteValue) })) : undefined,
      links: [{ href: "/r/jobs", label: "Open Jobs" }],
    });
  }

  if (/(book|won|sale|revenue|turnover|made|money|earn|£|income)/.test(q)) {
    const p = period(q, now);
    const from = ymd(now - (p.days - 1) * DAY);
    const booked = jobs.filter((j) => ["booked", "in_progress", "complete"].includes(j.status) && (j.startDate ?? "") >= from && (j.startDate ?? "") <= today);
    if (!money) return A(`${plural(booked.length, "job")} started ${p.label}. ${ownerOnly("The value")}`);
    const total = booked.reduce((s, j) => s + j.quoteValue, 0);
    return A(`You've **${gbp(total)}** of work started ${p.label}, across **${plural(booked.length, "job")}**.`, {
      figure: { label: `Work started ${p.label}`, value: gbp(total), note: plural(booked.length, "job") },
      bars: booked.sort((a, b) => b.quoteValue - a.quoteValue).slice(0, 6).map((j) => ({ label: j.ref, value: j.quoteValue, display: gbp(j.quoteValue) })),
      links: [{ href: "/r/jobs", label: "Open Jobs" }],
    });
  }

  if (/(material|deliver|arriv|on the way|coming|order|healeys|supplier)/.test(q)) {
    const open = db.orders.filter((o) => o.rooferId === org.id && OPEN.includes(o.status));
    if (!open.length) return A("No materials orders are open. Nothing is on the way.");
    const onWay = open.filter((o) => o.status === "dispatched");
    const ready = open.filter((o) => o.status === "ready");
    return A(`**${plural(onWay.length, "delivery", "deliveries")}** on the way${onWay.length ? ` (${list(onWay.slice(0, 3).map((o) => `${o.id} from ${name(o.supplierId)} to ${o.siteAddress.split(",")[0]}`))})` : ""}. ${plural(ready.length, "order")} ready at the yard and ${plural(open.length - onWay.length - ready.length, "more")} being prepared.`, {
      links: [{ href: "/r/deliveries", label: "Open Deliveries" }],
    });
  }

  if (/(crew|team|staff|who.?s on|working|on site)/.test(q)) {
    const live = jobs.filter((j) => j.status === "in_progress");
    const names = (ids: string[]) => ids.map((id) => db.workers.find((w) => w.id === id)?.name.split(" ")[0]).filter(Boolean) as string[];
    if (!live.length) return A("No jobs are on site right now.");
    return A(live.slice(0, 4).map((j) => `${j.ref} ${j.title} (${j.town}): ${list(names(j.crewIds)) || "no crew named"}`).join(". ") + ".", {
      links: [{ href: "/r/assign", label: "Open Crew" }],
    });
  }

  if (/(job|schedule|week|on site|start|roof|diary)/.test(q)) {
    const next = ymd(now + 7 * DAY);
    const on = jobs.filter((j) => (j.status === "in_progress") || (j.status === "booked" && (j.startDate ?? "") <= next)).sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""));
    if (!on.length) return A("Nothing is on site or starting in the next 7 days.");
    const live = on.filter((j) => j.status === "in_progress").length;
    return A(`**${plural(live, "job")}** on site now and **${plural(on.length - live, "more")}** starting in the next 7 days: ${list(on.slice(0, 4).map((j) => `${j.ref} ${j.title}, ${j.town}`))}.`, {
      links: [{ href: "/r/schedule", label: "Open Schedule" }],
    });
  }
  return null;
}

/** When Foreman doesn't recognise the question and no AI is set up. */
export function foremanFallback(org: Org, user: User): ForemanAnswer {
  return { text: `I can't answer that one yet. I know about your ${org.kind === "supplier" ? "orders, deliveries, stock, lorries coming in and your team" : "jobs, quotes, enquiries, materials and crew"}${seesMoney(user.role) ? ", and money" : ""}. Try one of the questions below.`, source: "app" };
}

/**
 * The figures Claude may answer from, for questions Foreman doesn't recognise. Only this company's own data, and money
 * only for the people who see money in the app.
 */
export function foremanFacts(db: Db, org: Org, user: User, now: number) {
  const money = seesMoney(user.role);
  const today = ymd(now);
  if (org.kind === "supplier") {
    const mine = db.orders.filter((o) => o.supplierId === org.id);
    const s7 = salesSummary(db, 7, { supplierId: org.id }, now), s30 = salesSummary(db, 30, { supplierId: org.id }, now);
    const rows = stockRows(db, org.id, now);
    return {
      company: org.name, kind: "builders merchant / roofing supplies yard", today, you: { name: user.name, role: user.role },
      ordersByStatus: Object.fromEntries(["submitted", "accepted", "picking", "ready", "dispatched"].map((s) => [s, mine.filter((o) => o.status === s).map((o) => ({ id: o.id, roofer: db.orgs.find((x) => x.id === o.rooferId)?.short, neededBy: o.neededBy, site: o.siteAddress }))])),
      problemsOpen: mine.filter((o) => o.issue?.open).map((o) => ({ id: o.id, problem: o.issue!.text })),
      stock: rows.map((r) => ({ item: r.product.name, sku: r.product.sku, unit: r.product.unit, inYard: r.onHand, free: r.available, status: r.status, bay: r.product.location, ...(money ? { pricePerUnit: r.product.price } : {}) })),
      lorriesIncoming: db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "sent").map((p) => ({ from: p.vendor, stage: p.stage, expected: p.expectedAt })),
      team: teamToday(db, org.id).map((m) => ({ name: m.name, role: m.role, picking: m.picking.map((o) => o.id), onRoad: m.onRoad.map((o) => o.id) })),
      ...(money ? { sales: { last7Days: Math.round(s7.total), last30Days: Math.round(s30.total), ordersLast30Days: s30.orders, byCustomer30Days: s30.byRoofer.map((r) => ({ name: r.name, value: Math.round(r.value) })), topItems30Days: s30.topItems.slice(0, 8).map((t) => ({ name: t.name, qty: t.qty, value: Math.round(t.value) })) } } : {}),
    };
  }
  const jobs = db.jobs.filter((j) => j.rooferId === org.id);
  const office = user.role === "owner" || user.role === "office";
  return {
    company: org.name, kind: "roofing company", today, you: { name: user.name, role: user.role },
    jobs: jobs.filter((j) => j.status !== "cancelled").map((j) => ({ ref: j.ref, title: j.title, status: j.status, town: j.town, start: j.startDate, days: j.days, ...(money ? { value: j.quoteValue } : {}) })),
    materialsOrders: db.orders.filter((o) => o.rooferId === org.id && OPEN.includes(o.status)).map((o) => ({ id: o.id, supplier: db.orgs.find((x) => x.id === o.supplierId)?.short, status: o.status, site: o.siteAddress, neededBy: o.neededBy })),
    ...(office ? { enquiriesWaiting: db.serviceRequests.filter((r) => r.status === "open" && r.offers.some((x) => x.rooferId === org.id && x.status === "sent")).map((r) => ({ kind: r.kind, job: r.jobType, town: r.town, asked: r.createdAt })) } : {}),
    ...(money ? { invoicesUnpaid: db.invoices.filter((i) => i.rooferId === org.id && !i.paidAt).map((i) => ({ number: i.number, total: invoiceTotal(i), state: invoiceState(i, now).label })) } : {}),
  };
}
