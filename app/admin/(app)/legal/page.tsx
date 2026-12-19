"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { Badge, Button, Card, CardHeader, Empty, PageHeader, Table, Td, Th } from "@/components/admin/ui";
import { AgreementForm } from "@/components/admin/OwnerAgreement";
import { BUSINESS, RETAIN_WON_DAYS } from "@/lib/config";
import { fmtDateTime } from "@/lib/ops/format";
import { useOps } from "@/lib/ops/store";
import { CLIENT_COMPANY, DRAFT_NOTE, LEGAL_VERSION, requestDue, SUBPROCESSORS, type LegalRecord, type PrivacyRequest } from "@/lib/legal";

type Data = { ownerName: string; version: string; agreement: LegalRecord | null; records: LegalRecord[]; requests: PrivacyRequest[] };

const yesNo = (v: boolean | undefined) => (v ? <Badge tone="green">Yes</Badge> : <Badge>No</Badge>);
const DAY = 86_400_000;

const KIND: Record<NonNullable<PrivacyRequest["kind"]>, { label: string; todo: string }> = {
  copy: { label: "Wants a copy", todo: "Check it's them (call or email the number or address on their enquiry). Open their enquiry under Leads and quotes and send them what we hold: details, answers, photos, quotes and messages." },
  correct: { label: "Wants a correction", todo: "Check it's them, open their enquiry under Leads and quotes, fix the detail, and tell them it's done." },
  stop: { label: "No more offers", todo: "Stop sending them offers and reminders straight away (no need to check ID for this). Note it on their enquiry so nobody adds them back." },
  delete: { label: "Wants deleting", todo: "Check it's them. Open their enquiry under Leads and quotes and use Delete enquiry (photos and messages go too). If a job went ahead, tell them we must keep the job and tax records for 6 years, and delete the rest." },
  other: { label: "Asked something", todo: "Read their note, check it's them, and reply." },
};

/** Tap a row to see why it matters and what to do. */
function Check({ title, state, tone, why, how, action }: { title: string; state: string; tone: "green" | "amber" | "red"; why: string; how: string; action?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-left text-sm hover:bg-silver-soft">
        <span className="min-w-0 flex-1 basis-40 font-medium text-night">{title}</span>
        <span className="max-w-full [&>span]:whitespace-normal"><Badge tone={tone} dot>{state}</Badge></span>
        <ChevronDown size={16} aria-hidden className={`flex-none text-steel transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-2 px-5 pb-4 text-sm text-steel">
          <p><b className="text-night">Why it matters:</b> {why}</p>
          <p><b className="text-night">How to fix it:</b> {how}</p>
          {action}
        </div>
      )}
    </li>
  );
}

export default function LegalAdminPage() {
  const { biz, db } = useOps();
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [now] = useState(() => Date.now()); // for overdue and age checks

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/legal", { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Couldn't load the privacy records.");
      setData(j as Data);
      setErr("");
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/legal", { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? "Couldn't load the privacy records."); return j as Data; })
      .then((j) => live && setData(j))
      .catch((e: Error) => live && setErr(e.message));
    return () => { live = false; };
  }, []);

  async function markDone(id: string) {
    const r = await fetch("/api/admin/legal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "request-done", id }) });
    if (r.ok) await load();
    else setErr("Couldn't update that request. Please try again.");
  }

  const leads = biz.leads;
  const homeowners = (data?.records ?? []).filter((r) => r.role === "homeowner").slice(0, 50);
  const open = (data?.requests ?? []).filter((r) => r.status === "open");

  // records past the period promised on the Legal & privacy page: listed for the owner to review, never deleted automatically
  const keep = useMemo(() => {
    const oldWon = leads.filter((l) => l.status === "won" && now - Date.parse(l.createdAt) > RETAIN_WON_DAYS * DAY).length;
    const inactiveCrew = db.crew.filter((c) => c.status === "inactive").length;
    const taxYearStart = (d: Date) => (d.getMonth() > 3 || (d.getMonth() === 3 && d.getDate() >= 6) ? d.getFullYear() : d.getFullYear() - 1);
    const cutoffYear = taxYearStart(new Date(now)) - 6; // keep the current tax year plus the 6 before it
    const oldShifts = db.timesheets.filter((t) => taxYearStart(new Date(`${t.date}T12:00:00Z`)) < cutoffYear).length;
    return { oldWon, inactiveCrew, oldShifts };
  }, [leads, db.crew, db.timesheets, now]);

  const missing = [!BUSINESS.legalName && "legal name", !BUSINESS.phone && "phone", !BUSINESS.email && "email", !BUSINESS.address && "address"].filter(Boolean) as string[];
  const link = "inline-flex min-h-10 items-center font-semibold text-brand underline";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Legal & privacy"
        sub={`Agreement, privacy requests, what to do next and customer consents · version ${LEGAL_VERSION}`}
        actions={<Link href="/legal" target="_blank" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand underline"><ExternalLink size={14} aria-hidden /> Public Legal &amp; privacy page</Link>}
      />
      {err && <p role="alert" className="rounded-2xl border border-danger bg-danger-tint p-4 text-sm text-danger">{err}</p>}

      <Card>
        <CardHeader title="Privacy requests" sub={open.length ? `${open.length} open: reply within one month` : "Requests from the public Legal & privacy page"} />
        {data?.requests.length ? (
          <ul className="divide-y divide-silver">
            {data.requests.map((r) => {
              const k = KIND[r.kind ?? "delete"];
              const due = requestDue(r);
              const late = r.status === "open" && Date.parse(due) < now;
              return (
                <li key={r.id} className="space-y-1.5 px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={r.status === "done" ? "slate" : late ? "red" : "amber"} dot>{r.status === "done" ? "Done" : k.label}</Badge>
                    <span className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere] font-medium text-night">{r.contact}</span>
                    <span className="text-xs text-steel">{fmtDateTime(r.at)}</span>
                  </div>
                  {r.note && <p className="[overflow-wrap:anywhere] text-steel">&ldquo;{r.note}&rdquo;</p>}
                  {r.status === "open" && (
                    <>
                      <p className={late ? "font-semibold text-danger" : "text-steel"}>{late ? "Overdue: the reply was due" : "Reply by"} {fmtDateTime(due)}.</p>
                      <p className="text-steel"><b className="text-night">What to do:</b> {k.todo}</p>
                      <div className="flex flex-wrap gap-2">
                        <Link href="/admin/leads" className="inline-flex min-h-10 items-center rounded-xl px-3 text-sm font-semibold text-brand underline">Find their enquiry</Link>
                        <Button size="sm" variant="secondary" onClick={() => markDone(r.id)}>Mark done</Button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>{data ? "No requests." : "Loading…"}</Empty>
        )}
      </Card>

      <Card>
        <CardHeader title="Service Agreement & Data Processing Agreement" sub={`Between the app operator and ${CLIENT_COMPANY}`} />
        <div className="p-5 text-sm">
          {!data ? (
            <p className="text-steel">Loading…</p>
          ) : data.agreement ? (
            <p><Badge tone="green" dot>Accepted</Badge> <span className="ml-1">Accepted by {data.agreement.name ?? "the owner"} (owner) for {data.agreement.company} on {fmtDateTime(data.agreement.at)}, version {data.agreement.version}.</span></p>
          ) : (
            <>
              <p className="mb-3"><Badge tone="amber" dot>Not yet accepted</Badge> <span className="ml-1">Version {data.version} needs accepting on behalf of {CLIENT_COMPANY}.</span></p>
              <AgreementForm ownerName={data.ownerName} onDone={(ok) => { if (ok) { void load(); router.refresh(); } }} />
            </>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="To finish your protection" sub="Tap a row to see why it matters and what to do" />
        <ul className="divide-y divide-silver">
          <Check
            title="Business details on the website"
            state={missing.length ? `Missing: ${missing.join(", ")}` : "All set"}
            tone={missing.length ? "amber" : "green"}
            why="Customers must be able to see who they're dealing with and how to reach you. The site leaves out anything not confirmed rather than show a wrong number or address."
            how="Send Max your trading name (or company name and number), phone, email and business address. They go on the quote form, the Legal & privacy page and supplier orders."
          />
          <Check
            title="ICO registration"
            state={BUSINESS.icoNumber ? `Registered (${BUSINESS.icoNumber})` : "Not recorded"}
            tone={BUSINESS.icoNumber ? "green" : "amber"}
            why="Most businesses that keep customer and staff records on a computer must pay the ICO data protection fee. Small businesses pay the lowest tier."
            how="Check and pay online at ico.org.uk (tier 1 is £52 a year, or £47 by direct debit). Then send Max your registration number so it shows on the Legal & privacy page."
            action={<a href="https://ico.org.uk/for-organisations/data-protection-fee/" target="_blank" rel="noreferrer" className={link}>Open the ICO fee page</a>}
          />
          <Check
            title="Written quote and cancellation form for home visits"
            state="Use for every job"
            tone="amber"
            why="When a job is agreed at the customer's home, they can cancel within 14 days. If they aren't given that in writing, the cancellation period can run on for up to 12 months."
            how="Use the written quote template and cancellation form in the legal pack Max made you. Don't start inside the 14 days unless the customer asks in writing."
          />
          <Check
            title="Privacy notice for your team"
            state="Give to each person"
            tone="amber"
            why="People who work for you must be told what's kept about them (hours, pay, licence and card checks, fines). Licence points and fines count as information about offences, which needs a short written policy."
            how="Give each team member the staff privacy notice from the legal pack (or the link to the staff section of the Legal & privacy page), and keep the policy document from the pack with your records."
            action={<a href="/legal#staff" target="_blank" className={link}>Open the staff section</a>}
          />
          <Check
            title="Insurance"
            state="Check yours"
            tone="amber"
            why="Employers' liability insurance is a legal must once you employ anyone. Public liability insurance covers damage or injury on a customer's property."
            how="Ask your broker for both, and keep the certificates. Subcontractors should show you their own public liability cover."
          />
          <Check
            title="Solicitor check of the paperwork"
            state="Recommended"
            tone="amber"
            why="The wording here and in the legal pack is a careful draft, but only a solicitor can confirm it fits your business."
            how="Take the legal pack to a Scottish solicitor. Business Gateway offers free business advice and can point you to one."
            action={<a href="https://www.bgateway.com" target="_blank" rel="noreferrer" className={link}>Open Business Gateway</a>}
          />
        </ul>
      </Card>

      <Card>
        <CardHeader title="How long we keep things" sub="Records past the time promised on the Legal & privacy page. Nothing is deleted without you." />
        <ul className="divide-y divide-silver">
          <Check
            title="Job customers who first got in touch over 6 years ago"
            state={`${keep.oldWon}`}
            tone={keep.oldWon ? "amber" : "green"}
            why="Job records are kept 6 years (or as long as the guarantee) for guarantees, insurance and tax. After that they should go."
            how="Open each one under Leads and quotes. Count 6 years from when the work finished, not the enquiry. If that has passed and no guarantee is still running, use Delete enquiry."
            action={keep.oldWon ? <Link href="/admin/leads" className={link}>Open Leads and quotes</Link> : undefined}
          />
          <Check
            title="People who no longer work for you"
            state={`${keep.inactiveCrew}`}
            tone={keep.inactiveCrew ? "amber" : "green"}
            why="Licence, card and training details are kept while someone works for you, then 1 year. Their hours and pay stay for tax."
            how="A year after someone leaves, open them under Team and clear the licence, card and training dates."
            action={keep.inactiveCrew ? <Link href="/admin/crew" className={link}>Open Team</Link> : undefined}
          />
          <Check
            title="Shifts older than 6 tax years"
            state={`${keep.oldShifts}`}
            tone={keep.oldShifts ? "amber" : "green"}
            why="Hours, pay and CIS records are kept 6 years after the end of the tax year (HMRC asks for at least 3)."
            how="Ask Max to clear shifts older than that. It's done for you, so nothing needed for tax goes by mistake."
          />
          <li className="px-5 py-3 text-sm text-steel">Unbooked enquiries go automatically after 6 months, and enquiries with an inspection but no job after 24 months.</li>
        </ul>
      </Card>

      <Card>
        <CardHeader title="Customer consents on each enquiry" sub="What each customer agreed to, saved with their enquiry" />
        {leads.length ? (
          <Table minWidth={720}>
            <thead><tr><Th>Customer</Th><Th>Enquiry</Th><Th>Version</Th><Th>Privacy notice</Th><Th>18+ and owner</Th><Th>Offers</Th></tr></thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id}>
                  <Td><Link href={`/admin/leads?lead=${l.id}`} className="font-medium underline">{l.name}</Link></Td>
                  <Td className="whitespace-nowrap text-steel">{fmtDateTime(l.createdAt)}</Td>
                  {l.legal ? (
                    <>
                      <Td>{l.legal.version}</Td>
                      <Td>{yesNo(l.legal.consents.privacy)}</Td>
                      <Td>{yesNo(l.legal.consents.adult)}</Td>
                      <Td>{yesNo(l.legal.consents.marketing)}</Td>
                    </>
                  ) : (
                    <td colSpan={4} className="border-b border-silver px-4 py-3 text-steel">Form consent only ({l.consentVersion ?? "v1"}): contact about this enquiry</td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Empty>No enquiries yet.</Empty>
        )}
      </Card>

      <Card>
        <CardHeader title="Recent privacy pop-up answers" sub="Anonymous: one random id per browser, no personal details" />
        {homeowners.length ? (
          <Table minWidth={600}>
            <thead><tr><Th>When</Th><Th>Browser id</Th><Th>Type</Th><Th>Version</Th><Th>18+ and owner</Th><Th>Offers</Th></tr></thead>
            <tbody>
              {homeowners.map((r) => (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap">{fmtDateTime(r.at)}</Td>
                  <Td className="font-mono text-xs">{r.userId.slice(0, 8)}</Td>
                  <Td>{r.kind === "acceptance" ? "Accepted" : "Changed choices"}</Td>
                  <Td>{r.version}</Td>
                  <Td>{yesNo(r.consents.adult)}</Td>
                  <Td>{yesNo(r.consents.marketing)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Empty>{data ? "None yet." : "Loading…"}</Empty>
        )}
      </Card>

      <Card>
        <CardHeader title="Services that handle data" sub="Listed publicly on the Legal & privacy page" />
        <Table minWidth={560}>
          <thead><tr><Th>Service</Th><Th>What for</Th><Th>Where</Th></tr></thead>
          <tbody>
            {SUBPROCESSORS.map((s) => (
              <tr key={s.name}><Td className="font-medium">{s.name}{s.status === "off" && <span className="ml-1"><Badge>switched off</Badge></span>}</Td><Td>{s.purpose}</Td><Td>{s.location}</Td></tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <p className="text-xs text-steel">{DRAFT_NOTE}</p>
    </div>
  );
}
