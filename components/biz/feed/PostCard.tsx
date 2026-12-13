// One post on the Network feed: a supplier's deal (with "Order this") or news. Plain markup plus a small client footer.
import Link from "next/link";
import { ExternalLink, Megaphone, Newspaper, ShoppingCart, Tag } from "lucide-react";
import type { Org, Post, Product } from "@/lib/types";
import { ago, gbp } from "@/lib/format";
import { canPostDeals, canPostNews, dayLabel, dealLiveAt, offLabel, unitOff } from "@/lib/biz/posts";
import { seesMoney } from "@/lib/biz/common";
import { ymd } from "@/lib/format";
import { CompanyMark } from "@/components/CompanyMark";
import { PostActions } from "./PostActions";

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const unitPrice = (p: Pick<Product, "price">) => gbp(p.price);

export function PostCard({ post, poster, viewer, products, now, results }: {
  post: Post; poster: Org; viewer: { org: Org; role: string }; products: Product[]; now: number;
  results?: { orders: number; amount: number }; // the supplier's own view: orders placed under this deal, and what was credited
}) {
  const own = post.orgId === viewer.org.id;
  const network = viewer.org.kind === "platform";
  const manage = network || (own && (post.kind === "deal" ? canPostDeals(viewer.org, viewer.role) : canPostNews(viewer.org, viewer.role)));
  const deal = post.kind === "deal" ? post.deal : undefined;
  const live = !!deal && dealLiveAt(post, now);
  const items = deal ? deal.skus.map((s) => products.find((p) => p.sku === s && p.supplierId === post.orgId)).filter((p): p is Product => !!p) : [];
  const off = deal ? offLabel(deal, items) : "";
  const money = seesMoney(viewer.role);
  const today = ymd(now);
  const ends = !deal ? "" : !live ? "Ended" : deal.endsOn === today ? "Last day today" : `Last day ${dayLabel(deal.endsOn)}`;
  const fromNetwork = poster.kind === "platform";
  const tag = deal
    ? { icon: Tag, text: "Deal", cls: "bg-amber-400 text-black" }
    : fromNetwork ? { icon: Megaphone, text: "From the network", cls: "bg-brand text-white" } : { icon: Newspaper, text: "News", cls: "bg-blue-50 text-blue-900 ring-1 ring-inset ring-blue-200" };
  return (
    <article id={post.id} className={`surface relative scroll-mt-28 overflow-hidden p-4 sm:p-5 ${deal && !live ? "opacity-75" : ""}`}>
      {deal && <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: "linear-gradient(90deg,#f59e0b,#ef4444)" }} />}
      <header className="flex items-start gap-3">
        <CompanyMark org={poster} height={40} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <b className="truncate">{poster.name.replace(/ \(demo\)$/, "")}</b>
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${tag.cls}`}><tag.icon size={11} aria-hidden />{tag.text}</span>
            {post.sample && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-200" title="Made-up example for the demo">Sample</span>}
          </p>
          <p className="text-xs text-mute">{poster.kind === "supplier" ? "Supplier" : poster.kind === "roofer" ? "Roofing company" : "D&G Roof Network"} · {poster.town} · {ago(post.createdAt, now)}</p>
        </div>
        {off && (
          <span className={`shrink-0 rounded-2xl px-3 py-2 text-center text-lg font-black leading-none text-white shadow-sm ${live ? "" : "grayscale"}`} style={{ background: "linear-gradient(135deg,#f59e0b,#ef4444)" }}>
            {deal?.off.kind === "percent" ? <>{deal.off.value}%<span className="block text-[10px] font-bold uppercase tracking-wider">off</span></> : <>{off.split(" per ")[0]}<span className="block text-[10px] font-bold uppercase tracking-wider">deal price</span></>}
          </span>
        )}
      </header>
      <h3 className="mt-3 text-lg font-bold leading-snug">{post.title}</h3>
      {post.body && <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed text-ink/90">{post.body}</p>}
      {post.link && (
        <a href={post.link} target="_blank" rel="noopener noreferrer nofollow ugc" className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-brand underline">
          <ExternalLink size={14} aria-hidden />{host(post.link)}
        </a>
      )}
      {deal && (
        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
          <p className={`mb-2 text-xs font-bold uppercase tracking-wide ${live ? "text-amber-900" : "text-mute"}`}>{ends}{live && off ? " · taken off your monthly statement" : ""}</p>
          <ul className="space-y-2">
            {items.map((p) => (
              <li key={p.sku} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="min-w-0 flex-1 text-sm">
                  <b className="block">{p.name}</b>
                  {money && <span className="text-xs text-mute tabular">{off ? <><s>{unitPrice(p)}</s> → <b className="text-good">{gbp(Math.round((p.price - unitOff(deal, p.price)) * 100) / 100)}</b></> : unitPrice(p)} per {p.unit}, ex VAT</span>}
                </span>
                {viewer.org.kind === "roofer" && live && (
                  <Link href={`/r/orders/new?supplier=${post.orgId}&sku=${encodeURIComponent(p.sku)}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white"><ShoppingCart size={15} aria-hidden />Order this</Link>
                )}
              </li>
            ))}
          </ul>
          {results && (
            <p className="mt-2 border-t border-amber-200 pt-2 text-xs font-semibold text-amber-900">
              {results.orders ? `${results.orders} order${results.orders === 1 ? "" : "s"} placed under this deal${money ? ` · ${gbp(results.amount)} to credit on statements` : ""}` : "No orders under this deal yet"}
            </p>
          )}
        </div>
      )}
      {network && (post.reports?.length ?? 0) > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl bg-bad-tint p-3 text-sm text-bad">
          {post.reports!.map((r) => <li key={r.orgId + r.at}>🚩 Reported {ago(r.at, now)}: {r.why}</li>)}
        </ul>
      )}
      <footer className="mt-4 border-t border-edge/70 pt-3">
        <PostActions id={post.id} useful={post.useful.length} usefulOn={post.useful.includes(viewer.org.id)} own={own} manage={manage} dealLive={live} network={network} />
      </footer>
    </article>
  );
}
