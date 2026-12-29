import Link from "next/link";
import { getDb } from "@/lib/store";
import { openCompany, openCustomer, restartDemo, switchDemo } from "@/lib/actions";
import { currentDemo, DEMO_IDS, DEMO_LABEL, type DemoId } from "@/lib/demo";
import { demoMode } from "@/lib/session";
import { ActButton } from "@/components/ActButton";
import { DemoTab } from "@/components/DemoTab";
import { btn } from "@/components/ui";
import type { Db } from "@/lib/types";
import { feedStats } from "@/lib/biz/recruit";
import { clock } from "@/lib/format";

export const dynamic = "force-dynamic";

/** Main page: the Demo 1 / Demo 2 switch, then that demo's way in. */
export default async function Home() {
  const [db, demo] = await Promise.all([getDb(), currentDemo()]);
  const open = demoMode();
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand">D&amp;G Roof Network OS · demo</p>
        <Link href="/login" className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-brand hover:bg-brand-tint">📱 Staff sign-in</Link>
      </div>
      {open && (
        <div role="group" aria-label="Choose a demo" className="clear-glass mt-3 mb-7 grid grid-cols-2 gap-1 rounded-2xl p-1 sm:max-w-xl">
          {DEMO_IDS.map((d) => (
            <form key={d} action={switchDemo.bind(null, d, false)}>
              <DemoTab name={DEMO_LABEL[d].name} blurb={DEMO_LABEL[d].blurb} on={demo === d} />
            </form>
          ))}
        </div>
      )}
      {demo === "1" ? <DemoOne db={db} /> : <DemoTwo db={db} />}
      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-edge pt-4 text-sm text-mute">
        <Link href="/legal" className="inline-flex min-h-10 items-center gap-1.5 font-medium text-brand underline">🔒 Privacy protected · Legal &amp; privacy</Link>
        {open && <RestartButton demo={demo} />}
      </footer>
    </main>
  );
}

function RestartButton({ demo }: { demo: DemoId }) {
  const name = DEMO_LABEL[demo].name;
  return (
    <ActButton action={restartDemo} className={`${btn} clear-glass clear-glass-hover text-ink`} confirm={`Start ${name} again with fresh sample data? Anything changed in ${name} is thrown away (the other demo is not touched).`}>
      Start {name} again
    </ActButton>
  );
}

/** Demo 1: Healeys, one roofing company and one of their customers. */
function DemoOne({ db }: { db: Db }) {
  const healeys = db.orgs.find((o) => o.id === "healeys");
  const cairn = db.orgs.find((o) => o.id === "cairn");
  const customer = db.homeowners.find((h) => h.id === "h_1");
  const first = customer?.name.split(" ")[0] ?? "The customer";
  const cards: { key: string; action: () => Promise<void>; color: string; role: string; name: string; place: string; text: string; cta: string }[] = [];
  if (healeys) cards.push({ key: "s", action: openCompany.bind(null, healeys.id), color: healeys.color, role: "Supplier", name: healeys.name, place: healeys.town,
    text: "Orders from Cairn Campbell coming in, the pick list, deliveries to site with proof, yard stock and reorders from the manufacturers.", cta: `Open ${healeys.short}` });
  if (cairn) cards.push({ key: "r", action: openCompany.bind(null, cairn.id), color: cairn.color, role: "Roofing company", name: cairn.name, place: cairn.town,
    text: `${first}'s quote request, jobs, ordering materials from Healeys, deliveries to site, crew and money.`, cta: `Open ${cairn.short}` });
  if (customer) cards.push({ key: "c", action: openCustomer, color: "var(--color-brand-dark)", role: "Customer", name: customer.name.replace(/\s*\(demo\)$/, ""), place: `${customer.address}, ${customer.town}`,
    text: "Asked Cairn Campbell for a quote to re-slate the roof. Sees the quote, chooses the materials and follows the job and the delivery.", cta: `Open ${first}'s view` });
  const steps: [string, string][] = [
    ["Customer", `${first} asks Cairn Campbell for a quote to re-slate the roof`],
    ["Cairn Campbell", "Sends the quote, wins the job and orders the slates straight into Healeys' system"],
    ["Healeys", "The yard picks the order and the driver delivers it to site, with who signed for it"],
    ["Customer", "Sees the materials arrive and the job move along, without phoning anyone"],
  ];
  return (
    <>
      <h1 className="text-3xl font-bold leading-tight sm:text-4xl">Healeys, a roofer and their customer</h1>
      <p className="mt-3 max-w-2xl text-[15px] text-mute">
        The whole chain with nothing else in the way: one supplier, one roofing company and one homeowner. Open any of the three to see their side.
        What you do on one side shows up on the others. Everything is sample data.
      </p>
      <ol className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([who, what], i) => (
          <li key={i} className="clear-glass min-w-0 rounded-xl px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-brand">{i + 1} · {who}</span>
            <span className="mt-1 block text-sm">{what}</span>
          </li>
        ))}
      </ol>
      <div className="mt-5 grid gap-5 md:grid-cols-3">
        {cards.map((c) => (
          <form key={c.key} action={c.action} className="min-w-0">
            <button className="clear-glass clear-glass-hover group flex h-full w-full flex-col overflow-hidden rounded-2xl text-left text-ink">
              {/* the card top keeps the company's solid colour; the rest of the card is clear glass */}
              <span className="block w-full px-5 py-5 text-white" style={{ background: c.color }}>
                <span className="block text-xs font-semibold uppercase tracking-wider text-white/80">{c.role}</span>
                <span className="mt-1 block text-xl font-bold leading-tight">{c.name}</span>
                <span className="block truncate text-sm text-white/80">{c.place}</span>
              </span>
              <span className="flex w-full flex-1 flex-col px-5 py-4">
                <span className="block flex-1 text-sm text-mute">{c.text}</span>
                <span className="mt-3 block font-semibold text-brand group-hover:underline">{c.cta} →</span>
              </span>
            </button>
          </form>
        ))}
      </div>
      {cairn?.quotePage?.on && (
        <Link href={`/quote/${cairn.id}`} className="clear-glass clear-glass-hover group mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-5 py-4 text-ink">
          <span className="min-w-0 flex-1 basis-64">
            <span className="block text-xs font-semibold uppercase tracking-wider text-mute">New customer · {cairn.short}&apos;s website</span>
            <span className="mt-0.5 block font-semibold">Get a roof price in 2 minutes and book a free inspection</span>
            <span className="block text-sm text-mute">Cairn Campbell&apos;s instant-quote page, now part of the OS: the lead lands in Cairn&apos;s Enquiries and becomes a job.</span>
          </span>
          <span className="font-semibold text-brand group-hover:underline">Open {cairn.short}&apos;s quote page →</span>
        </Link>
      )}
      <CareersLink looking={feedStats(db, clock()).looking} />
      <JoinLink />
    </>
  );
}

function JoinLink() {
  return (
    <Link href="/start" className="clear-glass clear-glass-hover group mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-5 py-4 text-ink">
      <span className="min-w-0 flex-1 basis-64">
        <span className="block text-xs font-semibold uppercase tracking-wider text-mute">Roofing companies</span>
        <span className="mt-0.5 block font-semibold">Put your roofing company on the network</span>
        <span className="block text-sm text-mute">Ask to join in 2 minutes. Once we&apos;ve checked it&apos;s a real roofing company, you sign in with your mobile and get your own quote page, ordering and jobs.</span>
      </span>
      <span className="font-semibold text-brand group-hover:underline">Ask to join →</span>
    </Link>
  );
}

function CareersLink({ looking }: { looking: number }) {
  return (
    <Link href="/careers" className="clear-glass clear-glass-hover group mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-5 py-4 text-ink">
      <span className="min-w-0 flex-1 basis-64">
        <span className="block text-xs font-semibold uppercase tracking-wider text-mute">Roofing careers · {looking} looking for work now</span>
        <span className="mt-0.5 block font-semibold">Keen to get into roofing? Apply once, every local roofer sees it</span>
        <span className="block text-sm text-mute">Apprentices, labourers and roofers apply in 3 minutes. Their application goes on the network feed, and roofing companies message them straight from it.</span>
      </span>
      <span className="font-semibold text-brand group-hover:underline">Open the careers page →</span>
    </Link>
  );
}

/** Demo 2: the full network — every supplier and roofing company, homeowners and the system owner. */
function DemoTwo({ db }: { db: Db }) {
  const suppliers = db.orgs.filter((o) => o.kind === "supplier");
  const roofers = db.orgs.filter((o) => o.kind === "roofer");
  const platform = db.orgs.find((o) => o.kind === "platform");
  return (
    <>
      <div className="mb-8">
        <h1 className="text-3xl font-bold leading-tight sm:text-4xl">Roofers and suppliers on one system</h1>
        <p className="mt-3 max-w-2xl text-[15px] text-mute">
          Roofing companies order materials straight into their supplier&apos;s system. The yard picks against a checklist, the roofer approves any swap,
          the driver records who signed for it and the roofer checks it in on site. Nothing on paper, nothing forgotten. Stock updates itself and
          the yard is told what to reorder before it runs out.
        </p>
        <p className="mt-3 text-sm text-mute">Open a company to see its dashboard. Everything is sample data.</p>
      </div>
      <Link href="/find" className="clear-glass clear-glass-hover group mb-5 block overflow-hidden rounded-[20px] text-ink">
        <span aria-hidden className="block h-1 w-full bg-[color:var(--color-brand)]" />
        <div className="flex flex-wrap items-center gap-4 px-5 py-5 sm:px-7">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-mute">Homeowners</p>
            <p className="mt-1 text-2xl font-bold tracking-tight">Find a verified roofer near you</p>
            <p className="mt-1 text-sm text-mute">Emergency or quote — the nearest roofers with a free crew, proven by real work on the D&amp;G Roof Network.</p>
          </div>
          <span className="clear-glass inline-flex min-h-11 items-center rounded-full px-4 font-semibold text-brand">Open the homeowner view →</span>
        </div>
      </Link>
      <div className="mb-5 grid gap-3 [&>a]:mt-0"><CareersLink looking={feedStats(db, clock()).looking} /><JoinLink /></div>
      <div className="grid gap-5 md:grid-cols-2">
        <Link href="/demo/suppliers" className="clear-glass clear-glass-hover group block overflow-hidden rounded-2xl text-ink">
          <div className="bg-brand px-5 py-6 text-white">
            <div className="text-sm uppercase tracking-wide text-white/80">Suppliers</div>
            <div className="mt-1 text-4xl font-bold">{suppliers.length}</div>
          </div>
          <div className="px-5 py-4">
            <p className="text-sm text-mute">Yards and builders merchants: orders coming in, pick lists, deliveries, stock, reorders and sales.</p>
            <p className="mt-3 font-semibold text-brand group-hover:underline">See suppliers →</p>
          </div>
        </Link>
        <Link href="/demo/roofers" className="clear-glass clear-glass-hover group block overflow-hidden rounded-2xl text-ink">
          <div className="bg-roof px-5 py-6 text-white">
            <div className="text-sm uppercase tracking-wide text-white/80">Roofing companies</div>
            <div className="mt-1 text-4xl font-bold">{roofers.length}</div>
          </div>
          <div className="px-5 py-4">
            <p className="text-sm text-mute">Roofers: find materials across every supplier, order for each job, track deliveries, check them in, see spend.</p>
            <p className="mt-3 font-semibold text-roof group-hover:underline dark:text-[#8ab8e6]">See roofing companies →</p>
          </div>
        </Link>
      </div>
      {platform && (
        <form action={openCompany.bind(null, platform.id)} className="mt-5">
          <button className="clear-glass clear-glass-hover flex w-full items-center justify-between gap-3 rounded-2xl px-5 py-4 text-left text-ink">
            <span><span className="block text-xs uppercase tracking-wide text-mute">System owner</span><span className="block font-semibold">{platform.name} — every company, every order, all sales and activity</span></span>
            <span className="shrink-0 font-semibold">Open →</span>
          </button>
        </form>
      )}
    </>
  );
}
