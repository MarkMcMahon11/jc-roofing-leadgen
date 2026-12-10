import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/store";
import { demoMode } from "@/lib/session";
import { OUTSIDE_STATUS, WINDOW_TEXT } from "@/lib/biz/outside";
import { clock, ymd } from "@/lib/format";
import { CompanyMark } from "@/components/CompanyMark";
import { SupplyReply } from "@/components/biz/outside/SupplyReply";

export const metadata: Metadata = { title: "Delivery request", robots: { index: false, follow: false }, referrer: "no-referrer" };
const dayText = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** Public: a merchant who isn't on the network opens the order from a text / email and answers with one tap. */
export default async function SupplyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const o = /^[A-Za-z0-9_-]{20,40}$/.test(token) ? db.outsideOrders.find((x) => x.token === token) : undefined;
  const org = o && db.orgs.find((x) => x.id === o.rooferId);
  const s = o && db.outsideSuppliers.find((x) => x.id === o.supplierId);
  if (!o || !org || !s) {
    return (
      <main className="mx-auto min-h-screen max-w-lg px-4 py-10">
        <div className="rounded-2xl border border-edge bg-card p-5 shadow-sm">
          <h1 className="text-xl font-bold">This link isn&apos;t valid</h1>
          <p className="mt-2 text-sm text-mute">It may have been copied wrongly. Please check the text or email you were sent, or phone the roofer who sent it.</p>
        </div>
      </main>
    );
  }
  const open = o.status === "sent" || o.status === "confirmed";
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}`;
  return (
    <div className="brand-scope min-h-screen" style={{ "--brand-raw": org.color } as React.CSSProperties}>
      <main className="mx-auto w-full max-w-lg px-4 py-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <CompanyMark org={org} height={40} />
          {org.phone && <a href={`tel:${org.phone.replace(/\s/g, "")}`} className="inline-flex min-h-11 items-center rounded-lg border border-edge bg-card px-3 text-sm font-semibold">Call {org.phone}</a>}
        </div>
        {demoMode() && <p className="mb-3 rounded-lg bg-amber-100 px-3 py-2 text-xs font-medium text-amber-900">Demo — sample order. Nothing is really sent to a supplier.</p>}
        <div className="rounded-2xl border border-edge bg-card p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-mute">Delivery request from {org.name}</p>
          <h1 className="text-2xl font-bold">{o.ref}</h1>
          <p className="mt-1 text-sm text-mute">For {s.name}{s.account ? ` · account ${s.account}` : ""}</p>
          <dl className="mt-5 space-y-3 text-sm">
            <div><dt className="font-semibold">Deliver to</dt><dd className="break-words">{o.siteName}<br />{o.address}<br /><a className="inline-flex min-h-10 items-center font-medium text-brand underline" href={map} target="_blank" rel="noreferrer noopener">Open in maps</a></dd></div>
            <div><dt className="font-semibold">Needed by</dt><dd>{dayText(o.deliverBy)} · {WINDOW_TEXT[o.window]}</dd></div>
            {(o.contactName || o.contactPhone) && <div><dt className="font-semibold">On site</dt><dd>{o.contactName}{o.contactPhone && <> · <a className="text-brand underline" href={`tel:${o.contactPhone.replace(/\s/g, "")}`}>{o.contactPhone}</a></>}</dd></div>}
            <div>
              <dt className="font-semibold">Materials</dt>
              <dd>
                <ul className="mt-1 divide-y divide-edge rounded-xl border border-edge">
                  {o.items.map((i, n) => <li key={n} className="flex justify-between gap-3 px-3 py-2"><span className="min-w-0 break-words">{i.description}</span><span className="shrink-0 text-right font-semibold tabular-nums">{i.qty} {i.unit}</span></li>)}
                </ul>
              </dd>
            </div>
            {o.notes && <div><dt className="font-semibold">Notes</dt><dd className="whitespace-pre-line break-words">{o.notes}</dd></div>}
          </dl>
          <div className="mt-6 border-t border-edge pt-5">
            {open
              ? <SupplyReply token={token} deliverBy={o.deliverBy} today={ymd(clock())} current={o.reply ? { action: o.reply.action, date: o.reply.date, note: o.reply.note } : undefined} />
              : <p role="status" className="rounded-xl bg-slate-100 p-3 text-sm">{o.status === "declined" ? "You told them you can't supply this order. Thank you." : `${OUTSIDE_STATUS[o.status].label}. Thank you.`}{org.phone ? ` Questions? Call ${org.phone}.` : ""}</p>}
          </div>
        </div>
        <div className="mt-5 rounded-2xl border border-edge bg-card p-4 text-sm">
          <p className="font-semibold">Get orders like this straight into your yard</p>
          <p className="mt-1 text-mute">{org.short} runs on the D&amp;G Roof Network. Merchants on the network get roofers&apos; orders with the stock already checked, picking lists, delivery routes and signed proof of delivery.</p>
          <Link href="/" className="mt-2 inline-flex min-h-10 items-center font-semibold text-brand">Ask about joining →</Link>
        </div>
      </main>
    </div>
  );
}
