import Link from "next/link";
import { BUSINESS } from "@/lib/config";
import { getLegalDoc } from "@/lib/store";
import {
  AGREEMENT_POINTS, CANCELLATION, CLIENT_COMPANY, COOKIES, DATA_WE_HOLD, DPO_NOTE, LAW, LEGAL_VERSION, NEVER_SOLD, NO_TRACKING, OPERATOR,
  ownerAcceptance, RETENTION, RIGHTS, STAFF_DATA, STAFF_WHY, SUBPROCESSORS, SUPPLIER_DATA, SWITCHED_OFF_NOTE, TERMS, WHERE_STORED, WHY, WORK_TERMS,
  type LegalRecord,
} from "@/lib/legal";
import { YourChoices, YourData } from "@/components/legal/LegalClient";

export const metadata = { title: `Legal & privacy – ${BUSINESS.name}` };
export const dynamic = "force-dynamic"; // shows the live agreement record

const SECTIONS = [
  ["privacy", "Privacy notice for customers"],
  ["cookies", "Cookies and this browser"],
  ["terms", "Website terms"],
  ["work", "Our work and your right to cancel"],
  ["staff", "If you work with us"],
  ["suppliers", "Suppliers"],
  ["sharing", "Who handles data for us"],
  ["keeping", "How long we keep things"],
  ["choices", "Your choices"],
  ["your-data", "See, correct or delete your data"],
  ["contact", "Contact"],
  ["business", "The business and the app operator"],
] as const;

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

export default async function LegalPage() {
  let agreement: LegalRecord | null = null;
  try {
    agreement = ownerAcceptance(await getLegalDoc());
  } catch {
    /* the page still shows; only the acceptance line is left out */
  }
  const who = BUSINESS.legalName || BUSINESS.name;
  const privacyEmail = BUSINESS.email || OPERATOR.email;
  const h2 = "scroll-mt-4 pt-5 text-lg font-bold";
  const h3 = "pt-1 font-semibold";
  const list = "list-disc space-y-1 pl-5";
  const n = (id: string) => SECTIONS.findIndex(([x]) => x === id) + 1;

  return (
    <main className="mx-auto w-full max-w-xl space-y-3 px-4 py-8 leading-relaxed">
      <Link href="/" className="inline-flex min-h-11 items-center text-mute underline">← Back to your quote</Link>
      <h1 className="text-2xl font-bold">Legal &amp; privacy</h1>
      <p className="rounded-xl bg-brand-tint p-3 text-sm">How {BUSINESS.name} looks after the information you give us, the terms for using this site, and how to use your rights. {NEVER_SOLD}</p>

      <nav aria-label="On this page" className="rounded-xl bg-white p-3 text-sm ring-1 ring-line">
        <ol className="list-decimal space-y-0.5 pl-5">
          {SECTIONS.map(([id, label]) => <li key={id}><a href={`#${id}`} className="inline-block py-1 underline">{label}</a></li>)}
        </ol>
      </nav>

      <h2 id="privacy" className={h2}>{n("privacy")}. Privacy notice for customers</h2>
      <p>{who}{BUSINESS.address ? ` (${BUSINESS.address})` : ""} decides how the information you give us is used: it&apos;s the &quot;controller&quot;. This app is built and run for them by {OPERATOR.company}, which handles the information only on their instructions. The law that applies is {LAW.name}.</p>
      <h3 className={h3}>What we hold</h3>
      <ul className={list}>{DATA_WE_HOLD.map((x) => <li key={x}>{x}</li>)}</ul>
      <h3 className={h3}>Why, and the legal basis</h3>
      <ul className={list}>{WHY.map((x) => <li key={x}>{x}</li>)}</ul>
      <h3 className={h3}>Where it&apos;s stored</h3>
      <p>{WHERE_STORED}</p>
      <h3 className={h3}>Your rights</h3>
      <ul className={list}>{RIGHTS.map((x) => <li key={x}>{x}</li>)}</ul>
      <p>We reply within one month. To complain to the regulator, contact the {LAW.regulator}: <a href={LAW.complainUrl} className="underline" target="_blank" rel="noreferrer">{LAW.complainUrl.replace("https://", "")}</a>.</p>

      <h2 id="cookies" className={h2}>{n("cookies")}. Cookies and this browser</h2>
      <p>{COOKIES}</p>

      <h2 id="terms" className={h2}>{n("terms")}. Website terms</h2>
      <ul className={list}>{TERMS.map((x) => <li key={x}>{x}</li>)}</ul>

      <h2 id="work" className={h2}>{n("work")}. Our work and your right to cancel</h2>
      <ul className={list}>{WORK_TERMS.map((x) => <li key={x}>{x}</li>)}</ul>
      <h3 className={h3}>Your right to cancel</h3>
      <ul className={list}>{CANCELLATION.map((x) => <li key={x}>{x}</li>)}</ul>

      <h2 id="staff" className={h2}>{n("staff")}. If you work with us</h2>
      <p>This part is for {BUSINESS.name}&apos;s employees and subcontractors.</p>
      <h3 className={h3}>What we hold about you</h3>
      <ul className={list}>{STAFF_DATA.map((x) => <li key={x}>{x}</li>)}</ul>
      <h3 className={h3}>Why</h3>
      <ul className={list}>{STAFF_WHY.map((x) => <li key={x}>{x}</li>)}</ul>
      <p className="rounded-xl bg-white p-3 text-sm ring-1 ring-line"><b>No location tracking.</b> {NO_TRACKING}</p>
      <p>You have the same rights as everyone else (see <a href="#your-data" className="underline">section {n("your-data")}</a>), including a copy of your hours and pay records. Ask {BUSINESS.name} directly.</p>

      <h2 id="suppliers" className={h2}>{n("suppliers")}. Suppliers</h2>
      <p>{SUPPLIER_DATA} We use this only to place, track and pay for orders.</p>

      <h2 id="sharing" className={h2}>{n("sharing")}. Who handles data for us</h2>
      <p>Vercel and Supabase work for us under contract. The address and map services are public services the app looks things up in. None of them may use your information for anything else.</p>
      <div className="overflow-x-auto rounded-xl ring-1 ring-line">
        <table className="w-full min-w-[30rem] bg-white text-left text-sm">
          <thead className="bg-cream"><tr><th className="p-2">Service</th><th className="p-2">What for</th><th className="p-2">Where</th></tr></thead>
          <tbody>
            {SUBPROCESSORS.map((s) => (
              <tr key={s.name} className="border-t border-sand">
                <td className="p-2 font-medium">{s.name}{s.status === "off" && <span className="ml-1 whitespace-nowrap text-xs font-normal text-mute">(switched off)</span>}</td>
                <td className="p-2">{s.purpose}</td>
                <td className="p-2">{s.location}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-mute">{SWITCHED_OFF_NOTE}</p>

      <h2 id="keeping" className={h2}>{n("keeping")}. How long we keep things</h2>
      <ul className={list}>{RETENTION.map((x) => <li key={x}>{x}</li>)}</ul>

      <h2 id="choices" className={h2}>{n("choices")}. Your choices</h2>
      <YourChoices />

      <h2 id="your-data" className={h2}>{n("your-data")}. See, correct or delete your data</h2>
      <YourData privacyEmail={privacyEmail} phone={BUSINESS.phone} business={BUSINESS.name} />

      <h2 id="contact" className={h2}>{n("contact")}. Contact</h2>
      <ul className={list}>
        <li>Privacy questions and requests: <a href={`mailto:${privacyEmail}`} className="underline">{privacyEmail}</a>{BUSINESS.phone ? `, or call ${BUSINESS.phone}` : ""}.{!BUSINESS.email && ` This address is run by ${OPERATOR.company}, which handles privacy requests for ${BUSINESS.name}.`}</li>
        <li>About your enquiry or your job: {BUSINESS.name}{BUSINESS.phone ? `, ${BUSINESS.phone}` : ""}{BUSINESS.email ? <>, <a href={`mailto:${BUSINESS.email}`} className="underline">{BUSINESS.email}</a></> : ""}.</li>
        <li>App operator: {OPERATOR.company} ({OPERATOR.name}), <a href={`mailto:${OPERATOR.email}`} className="underline">{OPERATOR.email}</a>.</li>
        {BUSINESS.icoNumber && <li>ICO registration number: {BUSINESS.icoNumber}.</li>}
        <li>Regulator: {LAW.regulator}, <a href={LAW.regulatorUrl} className="underline" target="_blank" rel="noreferrer">ico.org.uk</a>.</li>
      </ul>
      <p className="text-sm text-mute">{DPO_NOTE}</p>

      <h2 id="business" className={h2}>{n("business")}. The business and the app operator</h2>
      <p>{OPERATOR.company} and {CLIENT_COMPANY} have a Service Agreement and Data Processing Agreement (version {LEGAL_VERSION}). The main points:</p>
      <ul className={list}>{AGREEMENT_POINTS.map((x) => <li key={x}>{x}</li>)}</ul>
      {agreement && <p className="rounded-xl bg-white p-3 text-sm ring-1 ring-line">Accepted for {agreement.company} on {fmt(agreement.at)}.</p>}

      <p className="border-t border-sand pt-4 text-sm text-mute">Last updated {fmt(`${LEGAL_VERSION}T12:00:00Z`)}.</p>
    </main>
  );
}
