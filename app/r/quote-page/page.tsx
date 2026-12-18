import type { Metadata } from "next";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { clock } from "@/lib/format";
import { pageOf } from "@/lib/quotepage";
import { Card, Stat } from "@/components/ui";
import { QuotePageForm } from "@/components/biz/QuotePageForm";
import { ShareLink } from "@/components/biz/ShareLink";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Quote page" };

/** Owner/office: the roofer's own instant-quote page (brought over from the original roofer website) — settings and results. */
export default async function QuotePageSettings() {
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const p = pageOf(org);
  const now = clock();
  const leads = db.serviceRequests.filter((r) => r.source === "page" && r.offers[0]?.rooferId === org.id && now - Date.parse(r.createdAt) < 30 * 86_400_000);
  const booked = leads.filter((r) => r.offers[0]?.status === "accepted").length;
  const won = leads.filter((r) => r.offers[0]?.outcome === "chosen" || db.jobs.some((j) => j.id === r.offers[0]?.jobId && j.status !== "quoted" && j.status !== "cancelled")).length;
  const waiting = leads.filter((r) => r.status === "open" && r.offers[0]?.status === "sent").length;
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Quote page</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">Your own website page where customers get a price in 2 minutes from <b>your</b> prices and book a free inspection into your diary. Leads go only to you, land in <Link href="/r/enquiries" className="font-semibold text-brand underline">Enquiries</Link>, and become jobs and customers here. No lead fees.</p>
      <Card title="Your link" className="mb-5">
        <p className="mb-2 text-sm">{p.on ? "Live. Put it on your website, Facebook page, Google listing, van and business cards." : "Switched off. Customers who open it see your phone number instead."}</p>
        <ShareLink path={`/quote/${org.id}`} />
      </Card>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Prices given (30 days)" value={leads.length} i={0} />
        <Stat label="Inspections booked" value={booked} i={1} />
        <Stat label="Waiting for you" value={waiting} tone={waiting ? "warn" : undefined} href="/r/enquiries" i={2} />
        <Stat label="Turned into work" value={won} tone={won ? "good" : undefined} i={3} />
      </div>
      <Card title="Prices and settings">
        <QuotePageForm page={p} />
        {p.updatedAt && <p className="mt-4 text-xs text-mute">Last changed by {p.by} on {new Date(p.updatedAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}.</p>}
      </Card>
    </>
  );
}
