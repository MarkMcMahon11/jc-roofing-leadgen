// How someone looking for work appears on the network feed. Plain markup (no hooks), so the feed (server) and the
// apply form's live preview (browser) show exactly the same card.
import { BadgeCheck, Car, Clock, FileText, GraduationCap, HardHat, House, IdCard, MapPin, Route } from "lucide-react";
import type { Applicant } from "@/lib/types";
import { AGES, EXPERIENCE, HOURS, ROLES, SKILLS, START, STAGES, TICKETS, initials, shortName, type Stage } from "@/lib/biz/recruit-labels";

export type CardApplicant = Pick<Applicant, "name" | "town" | "ageBand" | "role" | "experience" | "skills" | "tickets" | "hours" | "start" | "travel" | "about">;

export const ROLE_LOOK: Record<Applicant["role"], { icon: typeof HardHat; ring: string; chip: string; grad: string }> = {
  apprentice: { icon: GraduationCap, ring: "ring-amber-300", chip: "bg-amber-50 text-amber-900 ring-amber-200", grad: "linear-gradient(135deg,#f59e0b,#d97706)" },
  labourer: { icon: HardHat, ring: "ring-teal-300", chip: "bg-teal-50 text-teal-900 ring-teal-200", grad: "linear-gradient(135deg,#14b8a6,#0f766e)" },
  roofer: { icon: House, ring: "ring-blue-300", chip: "bg-blue-50 text-blue-900 ring-blue-200", grad: "linear-gradient(135deg,#3b82f6,#1d4ed8)" },
};
const TICKET_ICON: Partial<Record<string, typeof Car>> = { cscs: IdCard, licence: BadgeCheck, transport: Car };

export function ApplicantCard({ a, miles, isNew, stage, interested, clamp = true, footer, full = false, cv }: {
  a: CardApplicant; miles?: number | null; isNew?: boolean; stage?: Stage; interested?: number; clamp?: boolean; footer?: React.ReactNode; full?: boolean;
  cv?: boolean; // shows a "CV" tag when they've added one
}) {
  const look = ROLE_LOOK[a.role] ?? ROLE_LOOK.apprentice;
  const Icon = look.icon;
  const name = full ? a.name : shortName(a);
  return (
    <article className="surface relative overflow-hidden p-4 sm:p-5">
      <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: look.grad }} />
      <div className="flex items-start gap-3">
        <span aria-hidden className={`grid size-12 shrink-0 place-items-center rounded-2xl text-base font-bold text-white ring-2 ring-offset-2 ring-offset-[color:var(--color-card,#fff)] ${look.ring}`} style={{ background: look.grad }}>{initials(a) || "?"}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="truncate text-lg font-bold leading-tight">{name || "Your name"}</h3>
            {isNew && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-black">New</span>}
            {stage && <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[11px] font-semibold text-brand ring-1 ring-inset ring-teal-200">{STAGES[stage]}</span>}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-mute">
            <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden />{a.town || "Your town"}</span>
            {miles !== undefined && miles !== null && <span>· {miles <= 1 ? "in your town" : `${miles} miles from you`}</span>}
            <span>· {AGES[a.ageBand] ?? ""}</span>
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold">
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1 ring-inset ${look.chip}`}><Icon size={13} aria-hidden />{ROLES[a.role]}</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-ink ring-1 ring-inset ring-slate-200 dark:ring-slate-300">{EXPERIENCE[a.experience]}</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-ink ring-1 ring-inset ring-slate-200 dark:ring-slate-300"><Clock size={12} aria-hidden />{START[a.start]} · {HOURS[a.hours].toLowerCase()}</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-ink ring-1 ring-inset ring-slate-200 dark:ring-slate-300"><Route size={12} aria-hidden />Travels {a.travel} miles</span>
        {cv && <span className="inline-flex items-center gap-1 rounded-full bg-brand-tint px-2.5 py-1 text-brand ring-1 ring-inset ring-teal-200"><FileText size={12} aria-hidden />CV</span>}
      </div>
      {a.about && <blockquote className={`mt-3 border-l-4 pl-3 text-[15px] leading-relaxed ${clamp ? "line-clamp-3" : "whitespace-pre-wrap"}`} style={{ borderColor: "color-mix(in srgb, var(--color-brand) 35%, transparent)" }}>&ldquo;{a.about}&rdquo;</blockquote>}
      {(a.skills.length > 0 || a.tickets.length > 0) && (
        <ul className="mt-3 flex flex-wrap gap-1.5 text-xs" aria-label="Skills and tickets">
          {a.tickets.map((t) => { const I = TICKET_ICON[t] ?? BadgeCheck; return <li key={t} className="inline-flex items-center gap-1 rounded-md bg-good-tint px-2 py-0.5 font-medium text-good"><I size={12} aria-hidden />{TICKETS[t as keyof typeof TICKETS] ?? t}</li>; })}
          {a.skills.map((s) => <li key={s} className="rounded-md border border-edge px-2 py-0.5 text-ink/80">{SKILLS[s as keyof typeof SKILLS] ?? s}</li>)}
        </ul>
      )}
      {(footer || interested !== undefined) && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-edge/70 pt-3">
          {interested !== undefined && <span className="mr-auto text-xs text-mute">{interested ? `${interested} compan${interested === 1 ? "y" : "ies"} interested` : "Be the first to get in touch"}</span>}
          {footer}
        </div>
      )}
    </article>
  );
}
