import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { requireMe } from "@/lib/auth";
import { clock, dateOnly } from "@/lib/format";
import { LEGAL_VERSION } from "@/lib/legal";
import { demoMode } from "@/lib/session";
import { smsEnabled } from "@/lib/sms";
import { emailEnabled } from "@/lib/deliver";
import { liabilityState, protectionChecklist, STATE_LABEL, type LiabilityState } from "@/lib/biz/protections";
import { markLiabilityChecked, markSolicitorChecked } from "@/lib/biz/protections-actions";
import { ActButton } from "@/components/ActButton";
import { CompanyForm, OwnInsuranceForm } from "@/components/protections/Forms";
import { Badge, Card, Table, btnGhost, type Tone } from "@/components/ui";

const TONE: Record<LiabilityState, Tone> = { missing: "red", unchecked: "amber", expired: "red", expiring: "amber", ok: "green" };

export default async function Protections() {
  const { db, org } = await requireMe("platform");
  const now = clock();
  const items = protectionChecklist(db, now, { demoMode: demoMode(), texts: smsEnabled(), email: emailEnabled() }, LEGAL_VERSION);
  const p = org.protections ?? {};
  const roofers = db.orgs.filter((o) => o.kind === "roofer")
    .map((o) => ({ o, s: liabilityState(o.liability, now) }))
    .sort((a, b) => ["unchecked", "expired", "missing", "expiring", "ok"].indexOf(a.s) - ["unchecked", "expired", "missing", "expiring", "ok"].indexOf(b.s));
  const done = items.filter((i) => i.done).length;
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Protections before real firms join</h1>
      <p className="mb-5 max-w-3xl text-sm text-mute">Five things that protect the network, the companies on it and you. {done} of 5 done. This is a checklist, not legal advice: have a solicitor read the terms before real firms join.</p>
      <ol className="mb-6 grid gap-3">
        {items.map((i) => (
          <li key={i.id} className="surface flex gap-3 p-4">
            {i.done ? <CheckCircle2 className="mt-0.5 shrink-0 text-good" size={22} aria-hidden /> : <Circle className="mt-0.5 shrink-0 text-mute" size={22} aria-hidden />}
            <div className="min-w-0">
              <h2 className="font-semibold">{i.n}. {i.title} <span className="sr-only">{i.done ? "(done)" : "(to do)"}</span></h2>
              <p className="mt-0.5 text-sm">{i.summary}</p>
              {i.todo.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm text-mute">{i.todo.map((t) => <li key={t}>{t}</li>)}</ul>}
            </div>
          </li>
        ))}
      </ol>

      <Card title="1. Terms of use" className="mb-5">
        <p className="text-sm">The terms say the network connects homeowners, roofing companies and suppliers: each roofing company does its own work under its own contract with the homeowner, and each supplier sells its own goods. Everyone agrees to them before using the app. <Link href="/legal#terms" className="font-semibold text-brand underline">Read the terms</Link></p>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          {p.solicitorVersion === LEGAL_VERSION
            ? <><Badge tone="green">Solicitor checked {dateOnly(p.solicitorCheckedAt!.slice(0, 10))}</Badge><ActButton className={btnGhost} action={markSolicitorChecked.bind(null, false)}>Undo</ActButton></>
            : <ActButton className={btnGhost} action={markSolicitorChecked.bind(null, true)} confirm={`Confirm a solicitor has read version ${LEGAL_VERSION} of the terms?`}>A solicitor has read version {LEGAL_VERSION}</ActButton>}
        </div>
      </Card>

      <Card title="2. Roofing companies' public liability insurance" className="mb-5">
        <p className="mb-3 text-sm text-mute">Ask for a photo of each certificate and check the insurer, cover and end date match. Homeowners are only matched with companies marked Checked. Renewals come back here.</p>
        <Table head={["Company", "Insurer", "Cover", "Ends", "Status", ""]}>
          {roofers.map(({ o, s }) => (
            <tr key={o.id}>
              <td className="px-4 py-2 font-medium">{o.name}</td>
              <td className="px-4 py-2">{o.liability?.insurer ?? "—"}</td>
              <td className="px-4 py-2">{o.liability ? `£${o.liability.cover}m` : "—"}</td>
              <td className="px-4 py-2 whitespace-nowrap">{o.liability ? dateOnly(o.liability.expires) : "—"}</td>
              <td className="px-4 py-2"><Badge tone={TONE[s]}>{STATE_LABEL[s]}</Badge></td>
              <td className="px-4 py-2">{s === "unchecked" && <ActButton className={btnGhost} action={markLiabilityChecked.bind(null, o.id)} confirm={`Have you seen ${o.name}'s certificate, and do the insurer, cover and end date match?`}>Seen the certificate</ActButton>}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="3. Sign-ins" className="mb-5">
        <ul className="grid gap-1 text-sm">
          <li>Texts (sign-in codes, reminders): {smsEnabled() ? <Badge tone="green">Connected</Badge> : <Badge tone="red">Not connected</Badge>}</li>
          <li>Emails (invoices, statements): {emailEnabled() ? <Badge tone="green">Connected</Badge> : <Badge tone="red">Not connected</Badge>}</li>
          <li>Demo role picker: {demoMode() ? <Badge tone="amber">On: anyone can pick a role</Badge> : <Badge tone="green">Off</Badge>}</li>
        </ul>
        <p className="mt-2 text-xs text-mute">Texts and emails are switched on in the project&apos;s settings. The demo goes off last, once texts work, or nobody could sign in.</p>
      </Card>

      <Card title="4. The company behind the network" className="mb-5">
        <p className="mb-3 text-sm text-mute">These go on the privacy notice, as the company responsible for the data. Until they&apos;re saved, the notice shows placeholders.</p>
        <CompanyForm current={p.company} />
      </Card>

      <Card title="5. The network's own insurance">
        <p className="mb-3 text-sm text-mute">Professional indemnity covers claims that the software cost someone money; cyber covers a data breach. Not required by law for a software business, but clients may ask for them.</p>
        <div className="grid gap-5">
          <OwnInsuranceForm kind="pi" label="Professional indemnity" current={p.insurance?.pi} />
          <OwnInsuranceForm kind="cyber" label="Cyber" current={p.insurance?.cyber} />
        </div>
      </Card>
    </>
  );
}
