"use server";
// Saving the protections: a roofing company's own insurance (owner only), and the system owner's checks and details.
import { act, fail, no, type Result } from "../act";
import { LEGAL_VERSION } from "../legal";
import { checkLiability, CompanyInput, LiabilityInput, OwnInsuranceInput, updateLiability } from "./protections";

const platformOnly = (kind: string) => { if (kind !== "platform") no("Only the system owner can do that."); };
const firstIssue = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "Check the form.";

/** Roofing company owner: enter or renew the public liability insurance. It waits for the system owner to check it. */
export async function saveLiability(raw: unknown): Promise<Result> {
  const p = LiabilityInput.safeParse(raw);
  if (!p.success) return fail(firstIssue(p.error));
  return act((db, me, now) => {
    if (me.org.kind !== "roofer" || me.user.role !== "owner") no("Only the company's owner can change its insurance.");
    const r = updateLiability(db, me.org, p.data, me.user, Date.parse(now));
    if ("error" in r) no(r.error);
  });
}

/** System owner: seen the certificate. */
export async function markLiabilityChecked(orgId: string): Promise<Result> {
  if (typeof orgId !== "string") return fail("Invalid request.");
  return act((db, me, now) => {
    platformOnly(me.org.kind);
    const r = checkLiability(db, orgId, me.user, Date.parse(now));
    if ("error" in r) no(r.error);
    return orgId;
  });
}

/** System owner: the registered company behind the network (goes on the legal page). */
export async function saveCompany(raw: unknown): Promise<Result> {
  const p = CompanyInput.safeParse(raw);
  if (!p.success) return fail(firstIssue(p.error));
  return act((_db, me, now) => {
    platformOnly(me.org.kind);
    me.org.protections = { ...me.org.protections, company: { ...p.data, at: now } };
  });
}

/** System owner: one of the network's own policies. An empty insurer removes it. */
export async function saveOwnInsurance(kind: "pi" | "cyber", raw: unknown): Promise<Result> {
  if (kind !== "pi" && kind !== "cyber") return fail("Invalid request.");
  const r0 = raw as { insurer?: unknown } | null;
  const clear = !!r0 && typeof r0.insurer === "string" && !r0.insurer.trim();
  const p = OwnInsuranceInput.safeParse(raw);
  if (!clear && !p.success) return fail(firstIssue(p.error));
  return act((_db, me, now) => {
    platformOnly(me.org.kind);
    const ins = { ...me.org.protections?.insurance };
    if (clear) delete ins[kind]; else ins[kind] = { ...p.data!, at: now };
    me.org.protections = { ...me.org.protections, insurance: ins };
  });
}

/** System owner: a solicitor has read this version of the terms (or undo). */
export async function markSolicitorChecked(done: boolean): Promise<Result> {
  if (typeof done !== "boolean") return fail("Invalid request.");
  return act((_db, me, now) => {
    platformOnly(me.org.kind);
    const p = { ...me.org.protections };
    if (done) { p.solicitorCheckedAt = now; p.solicitorVersion = LEGAL_VERSION; } else { delete p.solicitorCheckedAt; delete p.solicitorVersion; }
    me.org.protections = p;
  });
}
