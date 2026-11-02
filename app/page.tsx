import Link from "next/link";
import { getDb } from "@/lib/store";
import { openCompany } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function Home() {
  const db = await getDb();
  const suppliers = db.orgs.filter((o) => o.kind === "supplier");
  const roofers = db.orgs.filter((o) => o.kind === "roofer");
  const platform = db.orgs.find((o) => o.kind === "platform")!;
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand">D&amp;G Roof Network · demo</p>
        <h1 className="mt-1 text-3xl font-bold leading-tight sm:text-4xl">Roofers and suppliers on one system</h1>
        <p className="mt-3 max-w-2xl text-[15px] text-mute">
          Roofing companies order materials straight into their supplier&apos;s system. The yard picks against a checklist, the roofer approves any swap,
          the driver records who signed for it and the roofer checks it in on site. Nothing on paper, nothing forgotten. Stock updates itself and
          the yard is told what to reorder before it runs out.
        </p>
        <p className="mt-3 text-sm text-mute">Open a company to see its dashboard. Everything is sample data.</p>
      </div>
      <Link href="/find" className="hero rise group mb-5 block px-5 py-5 sm:px-7">
        <div className="relative z-[1] flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">Homeowners</p>
            <p className="mt-1 text-2xl font-bold tracking-tight">Find a verified roofer near you</p>
            <p className="mt-1 text-sm text-white/85">Emergency or quote — the nearest roofers with a free crew, proven by real work on the D&amp;G Roof Network.</p>
          </div>
          <span className="hero-chip inline-flex min-h-11 items-center rounded-full px-4 font-semibold group-hover:brightness-125">Open the homeowner view →</span>
        </div>
      </Link>
      <div className="grid gap-5 md:grid-cols-2">
        <Link href="/demo/suppliers" className="group block overflow-hidden rounded-2xl border border-edge bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
          <div className="bg-brand px-5 py-6 text-white">
            <div className="text-sm uppercase tracking-wide text-white/80">Suppliers</div>
            <div className="mt-1 text-4xl font-bold">{suppliers.length}</div>
          </div>
          <div className="px-5 py-4">
            <p className="text-sm text-mute">Yards and builders merchants: orders coming in, pick lists, deliveries, stock, reorders and sales.</p>
            <p className="mt-3 font-semibold text-brand group-hover:underline">See suppliers →</p>
          </div>
        </Link>
        <Link href="/demo/roofers" className="group block overflow-hidden rounded-2xl border border-edge bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
          <div className="bg-roof px-5 py-6 text-white">
            <div className="text-sm uppercase tracking-wide text-white/80">Roofing companies</div>
            <div className="mt-1 text-4xl font-bold">{roofers.length}</div>
          </div>
          <div className="px-5 py-4">
            <p className="text-sm text-mute">Roofers: find materials across every supplier, order for each job, track deliveries, check them in, see spend.</p>
            <p className="mt-3 font-semibold text-roof group-hover:underline">See roofing companies →</p>
          </div>
        </Link>
      </div>
      <form action={openCompany.bind(null, platform.id)} className="mt-5">
        <button className="flex w-full items-center justify-between gap-3 rounded-2xl px-5 py-4 text-left text-white shadow-sm hover:opacity-95" style={{ background: platform.color }}>
          <span><span className="block text-xs uppercase tracking-wide text-white/70">System owner</span><span className="block font-semibold">{platform.name} — every company, every order, all sales and activity</span></span>
          <span className="shrink-0 font-semibold">Open →</span>
        </button>
      </form>
      <footer className="mt-10 border-t border-edge pt-4 text-sm text-mute">
        <Link href="/legal" className="inline-flex min-h-10 items-center gap-1.5 font-medium text-brand underline">🔒 Privacy protected · Legal &amp; privacy</Link>
      </footer>
    </main>
  );
}
