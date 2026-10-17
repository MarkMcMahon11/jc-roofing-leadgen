import Link from "next/link";

export type HeroChip = { label: string; href?: string; tone?: "bad" | "warn" };

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Dashboard header: greeting, company, today's date, a live marker and the day at a glance. */
export function DashHero({ now, company, role, chips }: { now: number; company: string; role: string; chips: HeroChip[] }) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", minute: "2-digit", hour12: false, weekday: "long", day: "numeric", month: "long", year: "numeric" }).formatToParts(now).map((x) => [x.type, x.value]));
  const h = Number(p.hour);
  const greet = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const d = new Date(now);
  const date = `${p.weekday ?? DAYS[d.getUTCDay()]} ${p.day} ${p.month ?? MONTHS[d.getUTCMonth()]}`;
  return (
    <section className="hero rise mb-5 px-5 py-5 sm:px-7 sm:py-6">
      <div className="relative z-[1] flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/70">{company} · {role}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{greet}</h1>
          <p className="mt-1 text-sm text-white/80">{date}</p>
        </div>
        <p className="hero-chip inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold"><span className="live-dot" aria-hidden />Live · {p.hour}:{p.minute}</p>
      </div>
      {chips.length > 0 && (
        <ul className="relative z-[1] mt-4 flex flex-wrap gap-2">
          {chips.map((c, i) => {
            const body = <span className={`hero-chip inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${c.tone === "bad" ? "ring-1 ring-red-300/70" : c.tone === "warn" ? "ring-1 ring-amber-300/70" : ""}`}>{c.tone && <span aria-hidden className="size-2 rounded-full" style={{ background: c.tone === "bad" ? "#fca5a5" : "#fcd34d" }} />}{c.label}</span>;
            return <li key={i}>{c.href ? <Link href={c.href} className="rounded-full transition hover:brightness-125 focus-visible:outline-2 focus-visible:outline-white">{body}</Link> : body}</li>;
          })}
        </ul>
      )}
    </section>
  );
}
