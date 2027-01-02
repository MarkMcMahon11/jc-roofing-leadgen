import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { optionalMe, ROLE_LABEL } from "@/lib/auth";
import { getDb } from "@/lib/store";
import { operatorOf } from "@/lib/biz/protections";
import { Shell } from "@/components/Shell";
import { Badge, Card, Empty, Table } from "@/components/ui";
import { AcceptAgreement, ConsentChoices, YourData } from "@/components/LegalControls";
import type { LegalWho } from "@/components/LegalGate";
import { companyName } from "@/lib/biz/common";
import { companyAgreement, latestAcceptance, visibleAcceptances, visibleRequests } from "@/lib/biz/legal";
import { when } from "@/lib/format";
import {
  APP_NAME, COMPANY_ROLES, DATA_WE_HOLD, LAW, LEGAL_VERSION, NEVER_SOLD, RETENTION, RIGHTS, SA_DPA_POINTS, SUBPROCESSORS, TERMS, WHERE_STORED, WHY, requiredDone,
} from "@/lib/legal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Legal & privacy — D&G Roof Network" };

const SECTIONS = [
  ["privacy", "Privacy notice"],
  ["terms", "Terms of use"],
  ["agreement", "Service Agreement & DPA"],
  ["sharing", "Who we share data with"],
  ["choices", "Your choices"],
  ["your-data", "Your data"],
  ["contact", "Contact"],
] as const;

const List = ({ items }: { items: string[] }) => <ul className="list-disc space-y-1.5 pl-5 text-sm">{items.map((t) => <li key={t}>{t}</li>)}</ul>;
const H3 = ({ children }: { children: React.ReactNode }) => <h3 className="mb-1.5 mt-4 text-sm font-semibold first:mt-0">{children}</h3>;

export default async function LegalPage() {
  const me = await optionalMe();
  const OPERATOR = operatorOf(me?.db ?? (await getDb()));
  const who: LegalWho = me && {
    role: me.user.role, name: me.user.name, roleLabel: ROLE_LABEL[me.user.role], company: companyName(me.org),
    serverAccepted: (() => { const l = latestAcceptance(me.db, me.user.id); return !!l && l.version === LEGAL_VERSION && requiredDone(l.consents, me.user.role); })(),
  };
  const agreement = me && me.org.kind !== "platform" ? companyAgreement(me.db, me.org.id) : undefined;
  const canAccept = !!me && COMPANY_ROLES.includes(me.user.role) && me.org.kind !== "platform" && !agreement;
  const records = me && COMPANY_ROLES.includes(me.user.role) ? visibleAcceptances(me.db, me.user) : [];
  const requests = me ? visibleRequests(me.db, me.user) : [];
  const isPlatform = me?.user.role === "platform";

  const body = (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold text-brand"><ShieldCheck size={18} aria-hidden /> Privacy protected</p>
        <h1 className="mt-1 text-2xl font-bold">Legal &amp; privacy</h1>
        <p className="mt-1 text-sm text-mute">Privacy and security are built into {APP_NAME}. {NEVER_SOLD}</p>
        <nav aria-label="On this page" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} className="inline-flex min-h-10 items-center font-medium text-brand underline">{label}</a>)}
        </nav>
      </div>

      <Card title={<span id="privacy" className="scroll-mt-32">1. Privacy notice</span>}>
        <p className="text-sm">{OPERATOR.company} (run by {OPERATOR.name}) provides {APP_NAME}. This notice explains what we hold and why, under the {LAW.name}.</p>
        <H3>What we hold, about whom</H3>
        <List items={DATA_WE_HOLD} />
        <H3>Why we use it (and the legal basis)</H3>
        <List items={WHY} />
        <H3>Where it is stored</H3>
        <p className="text-sm">{WHERE_STORED}</p>
        <H3>How long we keep it</H3>
        <p className="text-sm">{RETENTION}</p>
        <H3>Who it is shared with</H3>
        <p className="text-sm">Only the companies you work with in the app (your roofer or supplier) and the service providers in <a href="#sharing" className="text-brand underline">section 4</a>. {NEVER_SOLD}</p>
        <H3>Your rights</H3>
        <List items={RIGHTS} />
        <H3>How to complain</H3>
        <p className="text-sm">Contact us first (section 7). You can also complain to the {LAW.regulator}: <a href={LAW.complainUrl} className="text-brand underline" target="_blank" rel="noreferrer">{LAW.complainUrl}</a>.</p>
      </Card>

      <Card title={<span id="terms" className="scroll-mt-32">2. Terms of use</span>}>
        <List items={TERMS} />
      </Card>

      <Card title={<span id="agreement" className="scroll-mt-32">3. Service Agreement &amp; Data Processing Agreement</span>} action={<Badge tone="teal">Version {LEGAL_VERSION}</Badge>}>
        <p className="text-sm">For roofing companies and builders&apos; merchants using {APP_NAME}. Key points:</p>
        <div className="mt-2"><List items={SA_DPA_POINTS} /></div>
        {me && me.org.kind !== "platform" && (
          <div className="mt-4 rounded-lg border border-edge p-3 text-sm">
            {agreement ? (
              <p><Badge tone="green">Accepted</Badge> <span className="ml-1">Accepted by <b>{agreement.name}</b> ({ROLE_LABEL[agreement.role]}) for <b>{agreement.company}</b> on {when(agreement.at)}, version {agreement.version}.</span></p>
            ) : (
              <p><Badge tone="amber">Not yet accepted</Badge> <span className="ml-1">{companyName(me.org)} hasn&apos;t accepted version {LEGAL_VERSION} yet{canAccept ? "." : " — ask your owner or manager."}</span></p>
            )}
            {canAccept && <AcceptAgreement who={who} />}
          </div>
        )}
        {records.length > 0 && (
          <div className="mt-4">
            <H3>{isPlatform ? "Acceptances across all companies" : `Acceptances at ${companyName(me!.org)}`} ({records.length})</H3>
            <Table head={["When", "Who", isPlatform ? "Company" : "Role", "Version", "Agreed to"]}>
              {records.slice(0, 300).map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2 whitespace-nowrap">{when(a.at)}</td>
                  <td className="px-4 py-2">{a.name}{isPlatform && <span className="block text-xs text-mute">{ROLE_LABEL[a.role]}</span>}</td>
                  <td className="px-4 py-2">{isPlatform ? a.company : ROLE_LABEL[a.role]}</td>
                  <td className="px-4 py-2">{a.version === LEGAL_VERSION ? a.version : <Badge tone="gray">{a.version} (old)</Badge>}</td>
                  <td className="px-4 py-2 text-xs">{Object.entries(a.consents).filter(([, v]) => v).map(([k]) => k.replace("sa_dpa", "SA + DPA")).join(", ")}</td>
                </tr>
              ))}
            </Table>
          </div>
        )}
      </Card>

      <Card title={<span id="sharing" className="scroll-mt-32">4. Who we share data with</span>}>
        <Table head={["Provider", "What for", "Where"]}>
          {SUBPROCESSORS.map((s) => (
            <tr key={s.name}><td className="px-4 py-2 font-medium">{s.name}</td><td className="px-4 py-2">{s.purpose}</td><td className="px-4 py-2">{s.location}</td></tr>
          ))}
        </Table>
      </Card>

      <Card title={<span id="choices" className="scroll-mt-32">5. Your choices</span>}>
        <ConsentChoices who={who} />
      </Card>

      <Card title={<span id="your-data" className="scroll-mt-32">6. Your data</span>}>
        <YourData who={who} email={OPERATOR.email} />
        {me && COMPANY_ROLES.includes(me.user.role) && requests.length > 0 && (
          <div className="mt-4">
            <H3>Deletion requests {isPlatform ? "across all companies" : `at ${companyName(me.org)}`}</H3>
            <ul className="divide-y divide-edge text-sm">
              {requests.slice(0, 100).map((r) => (
                <li key={r.id} className="py-2">
                  <b>{r.name}</b> ({ROLE_LABEL[r.role]}{isPlatform ? `, ${companyName(me.db.orgs.find((o) => o.id === r.orgId) ?? me.org)}` : ""}) · {when(r.at)} <Badge tone={r.status === "open" ? "amber" : "green"}>{r.status}</Badge>
                  {r.note && <span className="block text-mute">{r.note}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {(!me || !COMPANY_ROLES.includes(me.user.role)) && requests.length > 0 && <p className="mt-3 text-sm">You asked for deletion on {when(requests[0].at)} ({requests[0].status}).</p>}
        {me && COMPANY_ROLES.includes(me.user.role) && !requests.length && isPlatform && <Empty>No deletion requests.</Empty>}
      </Card>

      <Card title={<span id="contact" className="scroll-mt-32">7. Contact</span>}>
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-medium">Operator</dt><dd>{OPERATOR.name}, {OPERATOR.company}</dd>
          <dt className="font-medium">Privacy contact</dt><dd>{OPERATOR.email}</dd>
          {OPERATOR.ico && <><dt className="font-medium">ICO registration</dt><dd>{OPERATOR.ico}</dd></>}
          {OPERATOR.address && <><dt className="font-medium">Registered office</dt><dd>{OPERATOR.address}</dd></>}
          <dt className="font-medium">Regulator</dt><dd>{LAW.regulator} — <a href={LAW.regulatorUrl} className="text-brand underline" target="_blank" rel="noreferrer">{LAW.regulatorUrl}</a></dd>
        </dl>
      </Card>

      <p className="text-xs text-mute">Last updated: {LEGAL_VERSION}. Draft wording — final legal text to be confirmed before go-live.</p>
      {!me && <p className="text-sm"><Link href="/" className="font-semibold text-brand underline">← Back to D&amp;G Roof Network</Link></p>}
    </div>
  );

  if (me) return <Shell me={me}>{body}</Shell>;
  return <main className="px-4 py-8">{body}</main>;
}
