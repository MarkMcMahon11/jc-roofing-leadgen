import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { clock, dateOnly } from "@/lib/format";
import { ukDisplay } from "@/lib/phone-login";
import { BRAND_COLOURS } from "@/lib/biz/join-labels";
import { JOIN_KEEP_DAYS } from "@/lib/biz/join";
import { Card } from "@/components/ui";
import { JoinDecision } from "@/components/join/JoinDecision";

const when = (iso: string, now: number) => {
  const m = Math.round((now - Date.parse(iso)) / 60_000);
  if (m < 60) return m <= 1 ? "just now" : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
};

export default async function JoinRequests() {
  const { db } = await requireMe("platform");
  const now = clock();
  const waiting = db.joinRequests.filter((r) => r.status === "new");
  const decided = db.joinRequests.filter((r) => r.status !== "new");
  const supName = (id: string) => db.orgs.find((o) => o.id === id)?.name.replace(/ \(demo\)$/, "") ?? id;
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Companies asking to join</h1>
      <p className="mb-5 max-w-3xl text-sm text-mute">Roofing companies sign up at <Link href="/start" className="font-semibold text-brand underline">/start</Link>. Check each one is a real roofing company before approving: once approved it can sign in, order from suppliers and, when it switches its quote page on, take customers&apos; enquiries. Check their public liability certificate too: homeowners are only matched with companies whose insurance you&apos;ve checked and that has finished 3 jobs with a crew of two. They&apos;re texted either way.</p>
      {!waiting.length && <p className="surface mb-5 p-5 text-sm">No companies waiting. New requests show here and in your notifications.</p>}
      <div className="grid gap-4">
        {waiting.map((r) => (
          <Card key={r.id} title={<span className="flex items-center gap-2"><span aria-hidden className="inline-block size-3 rounded-full" style={{ background: r.color }} />{r.company}</span>}>
            <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
              <div><dt className="inline font-semibold">Town: </dt><dd className="inline">{r.town}</dd></div>
              <div><dt className="inline font-semibold">Covers: </dt><dd className="inline">{r.areas.join(", ")}</dd></div>
              <div><dt className="inline font-semibold">Owner: </dt><dd className="inline">{r.owner}</dd></div>
              <div><dt className="inline font-semibold">Mobile: </dt><dd className="inline"><a href={`tel:${r.phone}`} className="underline">{ukDisplay(r.phone)}</a></dd></div>
              <div><dt className="inline font-semibold">Email: </dt><dd className="inline break-all"><a href={`mailto:${r.email}`} className="underline">{r.email}</a></dd></div>
              <div><dt className="inline font-semibold">Colour: </dt><dd className="inline">{BRAND_COLOURS[r.color] ?? r.color}</dd></div>
              <div className="sm:col-span-2"><dt className="inline font-semibold">Account with: </dt><dd className="inline">{r.suppliers.length ? r.suppliers.map(supName).join(", ") : "no supplier on the network yet"}</dd></div>
              <div className="sm:col-span-2"><dt className="inline font-semibold">Public liability: </dt><dd className="inline">{r.insurance ? <>{r.insurance.insurer}, £{r.insurance.cover}m cover, ends {dateOnly(r.insurance.expires)}. <span className="text-mute">Ask them to email or text a photo of the certificate.</span></> : <span className="font-semibold text-bad">Not given (asked before insurance was required)</span>}</dd></div>
              {r.note && <div className="sm:col-span-2"><dt className="font-semibold">They wrote:</dt><dd className="whitespace-pre-line">{r.note}</dd></div>}
            </dl>
            <p className="mt-2 text-xs text-mute">Asked {when(r.at, now)}</p>
            <JoinDecision id={r.id} company={r.company} />
          </Card>
        ))}
      </div>
      {decided.length > 0 && (
        <Card title="Decided" className="mt-6">
          <ul className="divide-y divide-edge text-sm">
            {decided.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <b>{r.company}</b><span className="text-mute">{r.town}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.status === "approved" ? "bg-good-tint text-good" : "bg-bad-tint text-bad"}`}>{r.status === "approved" ? "Approved" : "Declined"}</span>
                <span className="text-mute">{r.decidedAt ? when(r.decidedAt, now) : ""}{r.reason ? ` · "${r.reason}"` : ""}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-mute">Requests are deleted {JOIN_KEEP_DAYS} days after you decide. An approved company stays on the network.</p>
        </Card>
      )}
    </>
  );
}
