import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Download, Eye, FileText, Phone, ShieldCheck } from "lucide-react";
import { requireMe } from "@/lib/auth";
import type { Org } from "@/lib/types";
import { ago, clock } from "@/lib/format";
import { companyName } from "@/lib/biz/common";
import { companyCanSee, daysLeft, firstName, interestedIn, isLive, milesFrom, ROLES } from "@/lib/biz/recruit";
import { cvInline, cvLabel } from "@/lib/biz/cv";
import { applicantParty, convoWith, orgParty, unreadIn } from "@/lib/biz/inbox";
import { ApplicantCard } from "@/components/careers/ApplicantCard";
import { StagePicker, ViewedPing } from "@/components/biz/recruit/RecruitControls";
import { Thread, type ThreadMsg } from "@/components/biz/inbox/Thread";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Applicant · Network feed" };

// "Jamie from Cairn Campbell"; demo logins are named "Cairn Campbell owner", so those just say the company
const introOf = (name: string, org: Org) => {
  const me = name.trim().split(/\s+/)[0] ?? "";
  const co = companyName(org);
  const isCompany = !me || [org.short, co].some((n) => n.toLowerCase() === me.toLowerCase() || n.toLowerCase().startsWith(`${me.toLowerCase()} `));
  return isCompany ? co : `${me} from ${co}`;
};
const lookingFor = (r: keyof typeof ROLES) => (r === "apprentice" ? "an apprenticeship" : r === "labourer" ? "labouring work" : "roofing work");

/** One person's full application, the company's private stage and note, and the conversation with them. */
export default async function Applicant({ params }: { params: Promise<{ id: string }> }) {
  const { db, org, user } = await requireMe("roofer", ["owner", "office"]);
  const { id } = await params;
  const now = clock();
  const a = db.applicants.find((x) => x.id === id);
  const convo = a ? convoWith(db, orgParty(org.id), applicantParty(a.id)) : undefined;
  const mine = a?.picks[org.id];
  // Visible while it's on the feed; afterwards only to a company already involved (talking to them, or hired them).
  // The CV download (/api/careers/cv/[id]) uses the same rule.
  if (!a || !companyCanSee(db, a, org.id, now)) {
    return (
      <div className="surface mx-auto max-w-xl p-6 text-center">
        <h1 className="text-xl font-bold">This application has come down</h1>
        <p className="mt-2 text-sm text-mute">The person has found work, hidden their application, or deleted it.</p>
        <Link href="/r/feed" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-white">Back to the feed</Link>
      </div>
    );
  }
  const first = firstName(a);
  const others = interestedIn(db, a).filter((x) => x !== org.id).length;
  const seen = (a.seenBy ?? []).includes(org.id);
  const msgs: ThreadMsg[] = (convo?.messages ?? []).map((m) => ({
    id: m.id, at: m.at, mine: m.from.kind === "org" && m.from.id === org.id,
    name: m.from.kind === "applicant" ? a.name : m.by === user.id ? "You" : m.name, text: m.text,
  }));
  const draft = convo ? undefined
    : `Hi ${first}, this is ${introOf(user.name, org)}. We saw your application on the D&G Roof Network and we'd like to chat about ${lookingFor(a.role)} with us. When suits you for a quick call?`;
  const off = !isLive(a, now);
  return (
    <div className="space-y-5">
      {!seen && <ViewedPing id={a.id} />}
      <Link href="/r/feed" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-brand"><ArrowLeft size={16} aria-hidden />Network feed</Link>
      {off && (
        <p role="status" className="rounded-2xl bg-warn-tint px-4 py-3 text-sm font-medium text-warn">
          {a.status === "hired" ? (a.hiredBy === org.id ? `${first} is down as hired by you. Their application is off the feed.` : `${first} has found work, so their application is off the feed.`) : `${first} has taken their application off the feed for now. You can still message them.`}
        </p>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <ApplicantCard a={a} full clamp={false} miles={milesFrom(org, a)} stage={mine?.stage} cv={!!a.cv} />
          <section className="surface p-4" aria-labelledby="cv-h">
            <h2 id="cv-h" className="flex items-center gap-2 font-bold"><FileText size={18} aria-hidden className="text-brand" />{first}&apos;s CV</h2>
            {a.cv ? (
              <>
                <p className="mt-1 text-sm text-mute">Their background: past jobs, school, training and tickets. {a.cv.sample ? "This one is a made-up sample for the demo." : cvLabel(a.cv)}</p>
                <a href={`/api/careers/cv/${a.id}`} target="_blank" rel="noopener noreferrer"
                  className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white">
                  {cvInline(a.cv.kind) ? <FileText size={16} aria-hidden /> : <Download size={16} aria-hidden />}
                  {cvInline(a.cv.kind) ? "Open CV" : "Download CV"}<span className="sr-only"> (opens in a new tab)</span>
                </a>
                <p className="mt-2 text-xs text-mute">Only owners and office staff can open it. Please don&apos;t forward it outside your company.</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-mute">{first} applied before CVs were asked for. Message them and ask about their background.</p>
            )}
          </section>
          <section className="surface p-4 text-sm">
            <ul className="space-y-2">
              <li className="flex items-start gap-2"><ShieldCheck size={16} aria-hidden className="mt-0.5 shrink-0 text-good" />Applied {ago(a.createdAt, now)}. Confirmed 16 or over. {isLive(a, now) ? `On the feed for ${daysLeft(a, now)} more days.` : ""}</li>
              <li className="flex items-start gap-2"><Eye size={16} aria-hidden className="mt-0.5 shrink-0 text-mute" />{others ? `${others} other compan${others === 1 ? "y is" : "ies are"} interested. Don't wait too long.` : "No other company has been in touch yet."}</li>
              <li className="flex items-start gap-2"><Phone size={16} aria-hidden className="mt-0.5 shrink-0 text-mute" />
                {a.showPhone ? <span>Happy to take a call: <a href={`tel:${a.phone.replace(/\s/g, "")}`} className="font-semibold text-brand underline">{a.phone}</a></span> : <span>{first} keeps their number private. Message below and they get a text straight away.</span>}
              </li>
            </ul>
          </section>
          <section className="surface p-4">
            <h2 className="mb-2 font-bold">Where {first} is with {companyName(org)}</h2>
            <StagePicker id={a.id} stage={mine?.stage} note={mine?.note} first={first} />
            {mine && <p className="mt-2 text-xs text-mute">Last changed by {mine.by}, {ago(mine.at, now)}. Only your company sees this.</p>}
          </section>
        </div>
        <div id="message" className="scroll-mt-24">
          <Thread conversationId={convo?.id} title={a.name} subtitle={`Looking for ${lookingFor(a.role)} · ${a.town}`} messages={msgs} unread={convo ? unreadIn(convo, orgParty(org.id)) : 0} to={{ kind: "staff", key: `applicant:${a.id}` }} draft={draft} />
          <p className="mt-2 text-xs text-mute">{first} gets a text with a private link to reply. Messages stay on the network, so your team can pick up the conversation in Messages too.</p>
        </div>
      </div>
    </div>
  );
}
