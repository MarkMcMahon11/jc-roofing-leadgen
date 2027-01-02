// The job's action plan: everything the crew need to prepare and build it. Scaffold parts by name, the roof materials
// with quantities, the order of work and the safety rules. The owner approves it, and that sends it straight to every
// crew member on the job (WhatsApp, plus their own account in the app). Anyone put on the job later gets it too, and
// when the scaffold is up and tagged the crew are told it's ready to start. The customer gets a link to their own
// version: what happens to their home day by day, the scaffold and the materials going on, with no prices. Mutates db.
import { createHash } from "node:crypto";
import type { Db, Job, User } from "../types";
import { dateOnly } from "../format";
import { queueMessage } from "./common";
import { scaffoldPlan, type ScaffoldPlan } from "./scaffold";
import { COVERINGS, takeoff } from "./takeoff";
import { SIZE_LIMITS, type HouseSpec } from "../roof3d";

/**
 * The home for the plan's 3D timelapse: the one the customer built, if they did, with the roofer's measurements on top;
 * otherwise drawn from the measurements (open ends give detached / semi / terrace, the gutter height the floors).
 */
export function houseForJob(job: Job, built?: HouseSpec): HouseSpec | null {
  const t = job.takeoff, sc = job.scaffoldPlan;
  const m = t ?? sc;
  if (!m && !built) return null;
  const clamp = (x: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, x));
  const base: HouseSpec = built ?? {
    form: m!.ends === 2 ? "detached" : m!.ends === 1 ? "semi" : "terrace", storeys: 2, roof: m!.roof, chimney: (t?.chimneys ?? 1) > 0, wall: "white",
    kind: t && COVERINGS[t.covering].kind === "tile" ? "tile" : "slate", colour: t && COVERINGS[t.covering].kind === "tile" ? "Terracotta" : "Blue-grey",
  };
  if (!m) return base;
  const storeys = sc ? (sc.eaves < 3.5 ? 1 : sc.eaves < 6.5 ? 2 : 3) : base.storeys;
  return {
    ...base, roof: m.roof, storeys, form: storeys === 1 && base.form === "detached" ? "bungalow" : base.form === "bungalow" && storeys > 1 ? "detached" : base.form,
    ...(t ? { chimney: t.chimneys > 0, kind: COVERINGS[t.covering].kind } : {}),
    pitch: m.pitch < 30 ? "shallow" : m.pitch < 40 ? "medium" : "steep",
    size: { length: clamp(m.length, SIZE_LIMITS.length), depth: clamp(m.depth, SIZE_LIMITS.depth) },
  };
}

const strip = <T extends { at: string; by: string }>(x?: T) => { if (!x) return null; const { at: _a, by: _b, ...rest } = x; return rest; };
/** What the plan is made from: if this changes after approval, the owner approves again. */
export const planFingerprint = (job: Job) => JSON.stringify({ t: strip(job.takeoff), s: strip(job.scaffoldPlan) });

export type PlanState = "none" | "draft" | "approved" | "changed";
export function planState(job: Job): PlanState {
  if (!job.takeoff && !job.scaffoldPlan) return "none";
  if (!job.plan) return "draft";
  return job.plan.fingerprint === planFingerprint(job) ? "approved" : "changed";
}

export type PlanLine = { name: string; qty: number; unit: string; why: string };
export type ActionPlan = { scaffold: ScaffoldPlan | null; materials: PlanLine[]; steps: string[]; safety: string[] };

/** The plan's contents. `names` maps a network item code to its name and unit (the network catalogue). */
export function actionPlan(job: Job, names: Map<string, { name: string; unit: string }>): ActionPlan {
  const scaffold = job.scaffoldPlan ? scaffoldPlan(job.scaffoldPlan) : null;
  const t = job.takeoff ? takeoff(job.takeoff) : null;
  const materials = (t?.lines ?? []).map((l) => ({ name: names.get(l.sku)?.name ?? l.sku, qty: l.qty, unit: names.get(l.sku)?.unit ?? "", why: l.why }));
  const c = job.takeoff ? COVERINGS[job.takeoff.covering] : null;
  const qty = (sku: string) => t?.lines.find((l) => l.sku === sku)?.qty;
  const steps: string[] = [
    "Before the first day: read this plan and the RAMS, check the materials on the delivery note against the list below, and make sure the skip is booked.",
    job.scaffoldPlan ? "Scaffold up (by the scaffold company): see the build steps. No roof work until it's inspected and tagged green." : "Scaffold or access in place, inspected and tagged before anyone goes up.",
  ];
  if (t && c) {
    const slate = c.kind === "slate";
    steps.push(
      `Strip the old ${slate ? "slates" : "tiles"} from the ridge down. Keep sound ones for repairs; everything else goes down the chute into the skip.`,
      "Check the rafters and sarking: replace anything rotten or split before the membrane goes on. Tell the office if it's more than expected.",
      `Membrane from the eaves up, 150 mm laps${qty("MB-PERMO") ? `: ${qty("MB-PERMO")} roll${qty("MB-PERMO") === 1 ? "" : "s"}` : ""}.`,
      `Battens at a ${c.gauge * 1000} mm gauge, nailed at every rafter${qty(c.batten) ? `: ${qty(c.batten)} lengths` : ""}.`,
      `${slate ? "Slates" : "Tiles"} on from the eaves${qty(job.takeoff!.covering) ? `: ${qty(job.takeoff!.covering)!.toLocaleString("en-GB")} ${c.label}` : ""}${slate ? ", a double course at the eaves, 2 nails each" : ", 1 nail each"}.`,
      `Ridge${t.geometry.hips ? ", hips" : ""}${t.geometry.verges ? " and verges" : ""} finished: ${t.geometry.ridge + t.geometry.hips} m of ridge${t.geometry.hips ? " and hip" : ""}.`,
      ...(job.takeoff!.chimneys || job.takeoff!.abutments || job.takeoff!.valleys ? ["Lead: chimney flashings, back gutters, aprons and any valleys or wall abutments, sealed."] : []),
    );
  }
  else if (job.type === "solar") steps.push(
    "Lift a few slates or tiles at a time and fix the roof brackets to the rafters, as the mounting system's instructions set out. Make each one watertight.",
    "Rails bolted to the brackets, straight and level.",
    "Panels clamped to the rails row by row, from the bottom up.",
    "DC cabling through the roof to the inverter by the MCS-certified installer; slates or tiles refitted and checked; system tested.",
  );
  steps.push("Clear the gutters and the site, walk round with the customer and get the job signed off in the app.", "Scaffold taken down by the scaffold company, top lift first.");
  const safety = [
    ...(scaffold?.safety ?? ["Nobody works at height without a safe way up and edge protection: a tagged scaffold or roof edge protection."]),
    "Check the asbestos status on the job before stripping: old felts, boards and cement slates can contain it. If in doubt, stop and call the office.",
    "Sign the RAMS in the app before you start.",
  ];
  return { scaffold, materials, steps, safety };
}

// ---------------- The plan, stage by stage, for the 3D model ----------------
export type StageInfo = { items: PlanLine[]; notes: string[] };
/** The solar system size, from the job or the customer's request ("4 kW"), if it's known. */
export function solarKw(job: Job, requestText = ""): number | null {
  const m = `${job.title} ${job.notes ?? ""} ${requestText}`.match(/(\d+(?:\.\d+)?)\s*kW/i);
  return m ? Number(m[1]) : null;
}

/**
 * What each stage of the 3D timelapse needs: the parts and materials for that step and what to do. The crew get the
 * scaffold parts by name and the safety rules; the customer gets the same steps without the parts list.
 */
export function planStages(job: Job, plan: ActionPlan, audience: "crew" | "home", kw: number | null = null): Record<string, StageInfo> {
  const t = job.takeoff;
  const c = t ? COVERINGS[t.covering] : null;
  const skus = t ? takeoff(t).lines.map((l) => l.sku) : [];
  const names = new Map(plan.materials.map((m, i) => [skus[i] ?? "", m]));
  const pick = (test: (sku: string) => boolean) => [...names].filter(([sku]) => test(sku)).map(([, m]) => m);
  const sc = plan.scaffold;
  const crew = audience === "crew";
  const solar = job.type === "solar";
  const out: Record<string, StageInfo> = {
    today: { items: [], notes: crew ? [plan.steps[0], "Check the asbestos status on the job before anything comes off.", "Sign the RAMS in the app."] : ["Please leave space for the delivery and the skip, and move cars away from the front of the house."] },
    scaffold: {
      items: crew ? sc?.parts.map((p) => ({ name: p.name, qty: p.qty, unit: p.unit, why: p.why })) ?? [] : [],
      notes: sc ? (crew ? [...sc.steps, ...sc.safety] : [`A working platform at ${sc.summary.platform} m, just under your gutter, with guard rails and brick guards.`, "It's inspected and tagged before anyone works on it, and at least every 7 days while it's up.", "Please keep children and pets away from it and never climb it."]) : [crew ? "Access in place, inspected and tagged before anyone goes up." : "Safe access is put up and checked before anyone works on the roof."],
    },
    done: { items: [], notes: crew ? ["Clear the gutters and the site, walk round with the customer and get the job signed off in the app.", "Scaffold taken down by the scaffold company, top lift first."] : ["Gutters and the garden are cleared, and we walk round it with you before you sign it off.", "The scaffold company takes the scaffold down, top first."] },
  };
  if (solar) {
    const n = kw ? Math.round(kw * 2.5) : null;
    out.hooks = { items: [], notes: [crew ? "Lift a few slates or tiles at a time, fix the brackets to the rafters as the mounting system's instructions set out, and make each one watertight." : "A few slates or tiles at a time are lifted and brackets fixed to the rafters underneath, then made watertight."] };
    out.rails = { items: [], notes: ["Rails bolted to the brackets, straight and level."] };
    out.panels = { items: n ? [{ name: "Solar panels", qty: n, unit: "panel", why: `About ${n} panels for a ${kw} kW system` }] : [], notes: [n ? `${n} panels, clamped to the rails row by row from the bottom up.` : "Panels clamped to the rails row by row, as the system design sets out."] };
    out.wiring = { items: [], notes: [crew ? "DC cabling through the roof to the inverter by the MCS-certified installer, then the system is tested." : "Cables go to the inverter, usually in the loft, and the system is switched on and tested by the certified installer."] };
    return out;
  }
  if (!c) return out;
  const slate = c.kind === "slate";
  out.strip = { items: [], notes: [crew ? plan.steps.find((s) => s.startsWith("Strip")) ?? "" : `The old ${slate ? "slates" : "tiles"} come off from the top down and go down a chute into the skip.`] };
  out.timber = { items: [], notes: [crew ? plan.steps.find((s) => s.startsWith("Check the rafters")) ?? "" : "The roof timbers are checked, and we tell you before replacing anything that's rotten."] };
  out.membrane = { items: pick((k) => k.startsWith("MB-")), notes: [crew ? "From the eaves up, 150 mm laps, fixed to the rafters." : "A breathable membrane keeps the weather out and lets the roof space breathe."] };
  const battens = pick((k) => k.startsWith("BT-") || k === "NL-GAL-65");
  if (!slate) out.battens = { items: battens, notes: [crew ? `Battens at a ${c.gauge * 1000} mm gauge, nailed at every rafter.` : "New treated battens, spaced for the new tiles."] };
  out.cover = { items: [...pick((k) => k === t!.covering || k === c.nail), ...(slate ? battens : [])], notes: [crew ? `From the eaves up${slate ? ", a double course at the eaves, 2 nails a slate" : ", 1 nail a tile"}.` : `Your new ${c.label}, fixed from the gutter to the ridge.`] };
  out.ridge = { items: pick((k) => /^(RD-|VG-|CM-|SD-|LD-)/.test(k)), notes: [crew ? "Ridge and hips bedded or dry-fixed, verges finished, lead flashings dressed and sealed." : "The ridge is finished along the top and the lead sealed round the chimney."] };
  return out;
}

/** The plan with the network's item names (for use on the server). */
export const planFor = (db: Db, job: Job) => actionPlan(job, new Map(db.products.map((p) => [p.sku, { name: p.name, unit: p.unit }])));

const accountOf = (db: Db, job: Job, workerId: string) => db.users.find((u) => u.orgId === job.rooferId && u.workerId === workerId);

/** The short message each crew member gets: what, where, when, and the headline numbers. */
export function planMessage(job: Job, plan: ActionPlan, company: string) {
  const when = job.startDate ? `starting ${dateOnly(job.startDate)}${job.days > 1 ? ` for ${job.days} days` : ""}` : "date to be confirmed";
  const sc = plan.scaffold?.summary;
  const bits = [
    sc && `scaffold ${sc.uprights} uprights, ${plan.scaffold!.parts.find((p) => p.name.startsWith("Scaffold boards"))?.qty ?? 0} boards, platform at ${sc.platform} m`,
    plan.materials.length && `materials: ${plan.materials.slice(0, 3).map((m) => `${m.qty.toLocaleString("en-GB")} ${m.name}`).join(", ")}${plan.materials.length > 3 ? ` and ${plan.materials.length - 3} more` : ""}`,
  ].filter(Boolean);
  return `Action plan for ${job.ref} ${job.title}, ${job.address}, ${when}. ${bits.length ? `${bits.join("; ")}. ` : ""}Full parts list, build steps and safety rules: open the job in the app, then Action plan. – ${company}`;
}

/** Send the plan to these crew members now (WhatsApp if they have a mobile, and their own account). Returns who got it. */
export function sendPlan(db: Db, job: Job, workerIds: string[], plan: ActionPlan, company: string, now: string): string[] {
  if (!job.plan) return [];
  const text = planMessage(job, plan, company);
  const got: string[] = [];
  for (const wid of workerIds) {
    const w = db.workers.find((x) => x.id === wid && x.rooferId === job.rooferId);
    if (!w) continue;
    if (w.phone) queueMessage(db, { orgId: job.rooferId, channel: "whatsapp", to: w.phone, toName: w.name, body: text, reason: "action plan", ref: job.id }, now);
    const account = accountOf(db, job, wid);
    if (account) db.notifications.unshift({ id: `plan_${job.id}_${wid}_${Date.parse(now)}`, at: now, orgId: job.rooferId, userId: account.id, text: `📋 Action plan for ${job.ref} ${job.title}: read it before you start`, href: `/r/jobs/${job.id}/plan`, level: "action", readBy: [] });
    job.plan.sent = [...job.plan.sent.filter((s) => s.workerId !== wid), { workerId: wid, at: now }];
    got.push(wid);
  }
  return got;
}

// ---------------- The customer's view ----------------
/** The customer's link: no login, the link itself is the key (like their invoice link). */
export const planToken = (job: Pick<Job, "id">) => createHash("sha256").update(`plan|${job.id}|${process.env.SESSION_SECRET ?? "dev"}`).digest("hex").slice(0, 24);
export const planLink = (job: Pick<Job, "id">) => `${(process.env.PUBLIC_SITE_URL ?? process.env.APP_URL ?? "").replace(/\/+$/, "")}/p/${planToken(job)}`;
export function findJobByPlanToken(db: Db, token: string): Job | undefined {
  if (!/^[a-f0-9]{24}$/.test(token)) return undefined;
  return db.jobs.find((j) => j.plan && planToken(j) === token);
}

/** What happens to the customer's home, in their words: the order of work and what it means for them. */
export function homeownerSteps(job: Job, plan: ActionPlan): { title: string; text: string }[] {
  const sc = plan.scaffold?.summary;
  const c = job.takeoff ? COVERINGS[job.takeoff.covering] : null;
  const slate = c?.kind === "slate";
  const covering = plan.materials[0];
  const out = [
    { title: "Before we start", text: "The materials are delivered and checked, and the skip arrives. Please leave space for the delivery and the skip, and move cars away from the front of the house." },
    { title: "Scaffold goes up", text: sc ? `The scaffold company builds it round ${sc.runs.length > 2 ? "the house" : "the front and back"}, with a working platform just under your gutter (${sc.platform} m up), guard rails and brick guards. It's inspected and tagged before anyone works on it.` : "Safe access is put up and checked before anyone works on the roof." },
  ];
  if (c) out.push(
    { title: "Old roof off", text: `The old ${slate ? "slates" : "tiles"} come off from the top down and go down a chute into the skip. The roof timbers are checked, and we tell you before replacing anything that's rotten.` },
    { title: "Membrane and battens", text: "A breathable membrane goes over the rafters to keep the weather out, then new battens to fix to." },
    { title: `New ${slate ? "slates" : "tiles"} on`, text: `${covering ? `${covering.qty.toLocaleString("en-GB")} new ${c.label}` : `New ${slate ? "slates" : "tiles"}`}, fixed from the gutter up to the ridge, then the ridge${job.takeoff?.roof === "hip" ? " and hips" : ""} finished${job.takeoff?.chimneys ? " and new lead round the chimney" : ""}.` },
  );
  else if (job.type === "solar") out.push(
    { title: "Roof brackets fitted", text: "A few slates or tiles at a time are lifted, brackets are fixed to the rafters underneath, and the roof is made watertight round each one." },
    { title: "Rails and panels", text: "Rails are bolted to the brackets, then the panels are clamped on row by row." },
    { title: "Wired up and tested", text: "Cables go to the inverter, usually in the loft, and the certified installer switches the system on and tests it." },
  );
  else out.push({ title: "The work", text: `${job.title}: the crew work through it as planned. They'll tell you before anything changes.` });
  out.push(
    { title: "Finished and tidied", text: "Gutters and the garden are cleared. We walk round it with you and you sign it off on the crew's phone." },
    { title: "Scaffold comes down", text: "The scaffold company takes it down, top first." },
  );
  return out;
}

export const HOME_SAFETY = [
  "Please keep children and pets away from the scaffold and never climb it, even in the evening.",
  "Keep windows near the roof shut while the old roof comes off: it's dusty.",
  "Park clear of the scaffold, the skip and the delivery area.",
  "If the weather turns, the crew may stop and cover the roof: that's normal and keeps your home dry.",
  "Anything worrying, such as a loose sheet or a fallen slate, call the roofer straight away.",
];

function tellCustomer(db: Db, job: Job, company: string, now: string, again: boolean) {
  const cust = db.customers.find((c) => c.id === job.customerId);
  if (!cust) return false;
  const when = job.startDate ? ` starting ${dateOnly(job.startDate)}` : "";
  const body = `Hi ${cust.name.split(" ")[0]}, ${again ? "we've updated the plan" : "here's the plan"} for the work on your home${when}: the scaffold, the materials and what happens each day. ${planLink(job)} – ${company}`;
  const to = cust.phone ? { channel: "sms" as const, to: cust.phone } : cust.email ? { channel: "email" as const, to: cust.email } : null;
  if (!to) return false;
  queueMessage(db, { orgId: job.rooferId, ...to, toName: cust.name, body, reason: "action plan (customer)", ref: job.id }, now);
  return true;
}

/** The owner approves the plan: it's sent to every crew member on the job and to the customer straight away. */
export function approvePlan(db: Db, job: Job, by: User, plan: ActionPlan, company: string, now: string): { sent: string[]; customer: boolean } | { error: string } {
  if (by.role !== "owner") return { error: "Only the owner can approve the action plan." };
  if (job.status === "complete" || job.status === "cancelled") return { error: "This job is closed." };
  if (planState(job) === "none") return { error: "Work out the scaffold or the roof materials first." };
  const again = !!job.plan;
  job.plan = { approvedAt: now, approvedBy: by.id, fingerprint: planFingerprint(job), sent: [], read: [] }; // a new approval: everyone reads it again
  const sent = sendPlan(db, job, job.crewIds, plan, company, now);
  const customer = tellCustomer(db, job, company, now, again);
  job.log = [...(job.log ?? []), { at: now, by: by.id, text: `Action plan approved: sent to ${sent.length} crew${customer ? " and the customer" : ""}` }].slice(-200);
  return { sent, customer };
}

/** A crew member confirms they've read it. */
export function markPlanRead(job: Job, workerId: string, now: string) {
  if (!job.plan || planState(job) !== "approved") return false;
  if (!job.plan.read.some((r) => r.workerId === workerId)) job.plan.read.push({ workerId, at: now });
  return true;
}

/** The scaffold is up and tagged: tell the crew the job's ready to start. */
export function tellScaffoldUp(db: Db, job: Job, company: string, now: string) {
  const text = `Scaffold's up at ${job.address} for ${job.ref} ${job.title}. Look for the green tag before you go up. Ready to start. – ${company}`;
  for (const wid of job.crewIds) {
    const w = db.workers.find((x) => x.id === wid && x.rooferId === job.rooferId);
    if (!w) continue;
    if (w.phone) queueMessage(db, { orgId: job.rooferId, channel: "whatsapp", to: w.phone, toName: w.name, body: text, reason: "scaffold up", ref: job.id }, now);
    const account = accountOf(db, job, wid);
    if (account) db.notifications.unshift({ id: `scup_${job.id}_${wid}_${Date.parse(now)}`, at: now, orgId: job.rooferId, userId: account.id, text: `🏗️ ${job.ref}: scaffold's up and tagged. Ready to start`, href: `/r/jobs/${job.id}/plan`, level: "info", readBy: [] });
  }
}
