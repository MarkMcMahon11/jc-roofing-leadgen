"use server";
import { act, fail, no, notify, type Result } from "../act";
import { canManage } from "./common";
import { placeOrHold } from "./order-create";
import { siteStatus } from "./sitematerials";

const day = (iso: string) => iso.slice(0, 10);

type Edit = { supplierId: string; lines: { sku: string; qty: number }[] };

/**
 * "Approve delivery": sends the ready-made order(s) that top a site back up. Without edits it sends exactly what was
 * shown (worked out again here from live stock, so it can't be tampered with); with edits it sends the owner's changes.
 */
export async function approveSiteDelivery(jobId: string, edits?: Edit[]): Promise<Result> {
  if (typeof jobId !== "string") return fail("Invalid request.");
  if (edits !== undefined && (!Array.isArray(edits) || edits.length > 6 || edits.some((e) => typeof e?.supplierId !== "string" || !Array.isArray(e.lines) || e.lines.length > 60 || e.lines.some((l) => typeof l?.sku !== "string" || !Number.isInteger(l.qty) || l.qty < 0 || l.qty > 100000)))) return fail("Check the quantities.");
  let ids: string[] = [];
  const r = await act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Only the roofing company can approve deliveries to its sites.");
    if (!canManage(user.role)) no("Only the owner or office can approve deliveries — use “Ask the office”.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    const st = siteStatus(db, org, job.id, Date.parse(now));
    if (!st) no("This site isn't short of anything any more — nothing to send.");
    const plan = (edits ?? st!.drafts.map((d) => ({ supplierId: d.supplierId, lines: d.lines.map((l) => ({ sku: l.sku, qty: l.qty })) })))
      .map((e) => ({ ...e, lines: e.lines.filter((l) => l.qty > 0) })).filter((e) => e.lines.length);
    if (!plan.length) no("Nothing to order — every quantity is 0.");
    for (const e of plan) {
      const supplier = db.orgs.find((o) => o.id === e.supplierId && o.kind === "supplier") ?? no("Unknown supplier.");
      const o = placeOrHold(db, user, org, supplier, {
        rooferId: org.id, jobId: job.id, channel: "app", jobRef: `${job.ref} ${job.title}`.slice(0, 80), siteAddress: job.address,
        fulfilment: "delivery", neededBy: st!.neededBy, window: "am", lines: e.lines,
        notes: `Site running low — approved by ${user.name} from the site materials check.`,
      }, now, "Site running low — delivery approved in one tap");
      ids.push(o.id);
    }
  });
  if (!r.ok) { ids = []; return r; }
  return { ok: true, id: ids.join(", ") };
}

/** Crew can't approve spending — this tells the owner and office the site needs materials. */
export async function askOfficeToApprove(jobId: string): Promise<Result> {
  if (typeof jobId !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Not available.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (!canManage(user.role) && !(user.workerId && job.crewIds.includes(user.workerId))) no("Only the crew on this job can ask for its materials.");
    const st = siteStatus(db, org, job.id, Date.parse(now));
    if (!st) no("This site isn't short of anything right now.");
    const key = `ao_${job.id}_${day(now)}`;
    if (db.notifications.some((n) => n.id.startsWith(key))) no("The office has already been asked today.");
    notify(db, org.id, `${user.name} says ${job.ref} ${job.title} is running low: ${st!.shortLines.map((l) => `${l.short} ${l.unit} ${l.name}`).join(", ")} — the order is ready, approve delivery`, `/r/jobs/${job.id}/restock`, "action", ["owner", "office"]);
    db.notifications[0].id = `${key}_${db.notifications[0].id}`; // stable key so the same site isn't flagged twice in a day
  });
}

/** Supplier: remind a customer that their site is running low (the order is ready for them to approve). */
export async function nudgeRoofer(jobId: string): Promise<Result> {
  if (typeof jobId !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "supplier" || !["manager", "counter"].includes(user.role)) no("Only the manager or counter can do this.");
    const job = db.jobs.find((j) => j.id === jobId) ?? no("Job not found.");
    const roofer = db.orgs.find((o) => o.id === job.rooferId) ?? no("Customer not found.");
    if (!roofer.trusted?.includes(org.id) && roofer.preferred !== org.id) no("Only for customers who list you as their supplier.");
    const st = siteStatus(db, roofer, job.id, Date.parse(now));
    if (!st) no("That site isn't short of anything now.");
    const key = `ng_${org.id}_${job.id}_${day(now)}`;
    if (db.notifications.some((n) => n.id.startsWith(key))) no("You've already reminded them today.");
    notify(db, roofer.id, `${org.short}: ${job.ref} ${job.title} is running low — we have the stock ready. Approve the delivery and we'll send it ${st!.neededBy}.`, `/r/jobs/${job.id}/restock`, "action", ["owner", "office"]);
    db.notifications[0].id = `${key}_${db.notifications[0].id}`;
  });
}

/**
 * Owner / office: set the job's real materials list (what the whole job needs). An empty list goes back to the
 * suggested list for the job type. "Running low" and the ready-made orders follow this list straight away.
 */
export async function setJobMaterials(jobId: string, lines: { sku: string; qty: number }[]): Promise<Result> {
  if (typeof jobId !== "string" || !Array.isArray(lines) || lines.length > 80) return fail("Invalid request.");
  if (lines.some((l) => typeof l?.sku !== "string" || !Number.isInteger(l.qty) || l.qty < 1 || l.qty > 1_000_000)) return fail("Quantities must be whole numbers from 1.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can change a job's materials list.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (job.status === "complete" || job.status === "cancelled") no("This job is finished.");
    const merged = new Map<string, number>();
    for (const l of lines) {
      if (!db.products.some((p) => p.sku === l.sku && p.active)) no(`${l.sku} isn't sold by any supplier on the network.`);
      merged.set(l.sku, (merged.get(l.sku) ?? 0) + l.qty);
    }
    if (merged.size) {
      job.materials = [...merged].map(([sku, qty]) => ({ sku, qty }));
      job.materialsBy = { name: user.name, at: now };
    } else { job.materials = undefined; job.materialsBy = undefined; }
    job.log = [...(job.log ?? []), { at: now, by: user.id, text: merged.size ? `Materials list updated by ${user.name} (${merged.size} items)` : `Materials list reset to the suggested list by ${user.name}` }].slice(-200);
  });
}

/**
 * Owner / office: approve the homeowner's material choices — swaps them into the job's materials list and orders
 * everything still needed from the nearest/trusted supplier with stock (split across suppliers if one hasn't enough).
 * Suppliers get the orders as normal and deliver to the site.
 */
export async function approveHomeownerMaterials(jobId: string): Promise<Result> {
  if (typeof jobId !== "string") return fail("Invalid request.");
  const { planWithChoices } = await import("./homechoices");
  const { siteLines, draftOrders } = await import("./sitematerials");
  const { offersFor } = await import("../views");
  let ids: string[] = [];
  const r = await act((db, { user, org }, now) => {
    ids = []; // the write can be retried — start clean each time
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can approve and order materials.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (job.status === "complete" || job.status === "cancelled") no("This job is finished.");
    const req = job.requestId ? db.serviceRequests.find((x) => x.id === job.requestId) : undefined;
    if (!req?.materialChoices?.length) no("The homeowner hasn't chosen materials for this job.");
    const before = siteLines(db, job);
    const { plan, changes } = planWithChoices(db, job.materials?.length ? job.materials : before.map((l) => ({ sku: l.sku, qty: l.needed })), req!.materialChoices!);
    const already = changes.filter((c) => c.from && before.some((l) => l.sku === c.from && l.delivered + l.coming > 0));
    if (already.length) no(`${already.map((c) => c.group).join(", ")} is already ordered for this job — change or cancel that order first, then approve.`);
    job.materials = plan;
    job.materialsBy = { name: `${user.name} (homeowner's choices)`, at: now };
    const short = siteLines(db, job).filter((l) => l.short > 0);
    if (!short.length) no("Everything on the list is already delivered or on its way.");
    const t = Date.parse(now);
    const ymdUK = (x: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(x);
    const tomorrow = ymdUK(t + 86_400_000);
    const dayBefore = job.startDate ? new Date(Date.parse(`${job.startDate}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10) : tomorrow;
    const neededBy = dayBefore < tomorrow ? tomorrow : dayBefore;
    for (const d of draftOrders(short, offersFor(db, org, t), org)) {
      const supplier = db.orgs.find((o) => o.id === d.supplierId && o.kind === "supplier");
      if (!supplier) continue;
      ids.push(placeOrHold(db, user, org, supplier, {
        rooferId: org.id, jobId: job.id, channel: "app", jobRef: `${job.ref} ${job.title}`.slice(0, 80), siteAddress: job.address,
        fulfilment: "delivery", neededBy, window: "am", lines: d.lines.map((l) => ({ sku: l.sku, qty: l.qty })),
        notes: `Homeowner's chosen materials — approved by ${user.name}.`,
      }, now, "Homeowner's chosen materials — approved and ordered").id);
    }
    if (!ids.length) no("No supplier on the network sells these items right now.");
    req!.materialsOrderedAt = now; // choices are locked once the roofer has approved them
    const heldN = ids.filter((x) => x.startsWith("HOLD-")).length;
    req!.timeline.push({ at: now, text: heldN ? `${org.short} approved your materials — final sign-off from their office before they're ordered` : `${org.short} approved your materials and ordered them (${ids.length} deliver${ids.length === 1 ? "y" : "ies"} to your property)` });
  });
  if (!r.ok) { ids = []; return r; }
  return { ok: true, id: ids.join(", ") };
}

/**
 * Owner / office: measure the roof → the materials list. Works the list out again here from the measurements (the
 * browser's copy is only a preview), saves it as the job's materials list, and with `order` sends what the site still
 * needs to the best supplier with stock (trusted first), all in one tap. Big orders still wait for the owner's OK.
 */
export async function saveRoofTakeoff(jobId: string, raw: unknown, order: boolean): Promise<Result> {
  if (typeof jobId !== "string" || typeof order !== "boolean") return fail("Invalid request.");
  const { TakeoffInput, takeoff } = await import("./takeoff");
  const p = TakeoffInput.safeParse(raw);
  if (!p.success) return fail("Check the measurements: walls 3 to 60 m long and 3 to 25 m deep, pitch 15° to 60°.");
  let ids: string[] = [];
  let held = 0;
  const r = await act((db, { user, org }, now) => {
    ids = []; held = 0;
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can set a job's materials.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (job.status === "complete" || job.status === "cancelled") no("This job is finished.");
    const sold = new Set(db.products.filter((x) => x.active).map((x) => x.sku));
    const t = takeoff(p.data, sold);
    if (!t.lines.length) no("None of these materials are sold on the network yet.");
    job.materials = t.lines.map((l) => ({ sku: l.sku, qty: l.qty }));
    job.materialsBy = { name: user.name, at: now };
    job.takeoff = { ...p.data, at: now, by: user.id };
    job.log = [...(job.log ?? []), { at: now, by: user.id, text: `Roof measured by ${user.name}: ${t.geometry.area} m², ${t.lines.length} items on the materials list` }].slice(-200);
    if (!order) return;
    const st = siteStatus(db, org, job.id, Date.parse(now));
    if (!st) return; // everything's already delivered or on its way
    if (!st.drafts.length) no("Saved, but no supplier on the network has these in stock right now. Try again later or order by hand.");
    for (const d of st.drafts) {
      const supplier = db.orgs.find((o) => o.id === d.supplierId && o.kind === "supplier") ?? no("Unknown supplier.");
      const o = placeOrHold(db, user, org, supplier, {
        rooferId: org.id, jobId: job.id, channel: "app", jobRef: `${job.ref} ${job.title}`.slice(0, 80), siteAddress: job.address,
        fulfilment: "delivery", neededBy: st.neededBy, window: "am", lines: d.lines.map((l) => ({ sku: l.sku, qty: l.qty })),
        notes: `Worked out from the roof measurements (${t.geometry.area} m²) by ${user.name}.`,
      }, now, "Ordered from the roof measurements in one tap");
      ids.push(o.id);
      if (o.held) held++;
    }
  });
  if (!r.ok) { ids = []; return r; }
  return { ok: true, id: [ids.join(", "), held ? `held:${held}` : ""].filter(Boolean).join("|") };
}
