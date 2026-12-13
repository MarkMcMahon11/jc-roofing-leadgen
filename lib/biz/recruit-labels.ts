// Words for the recruitment pages, shared by the server and the browser (no server-only imports here).
import type { Applicant } from "../types";

export const ROLES = { apprentice: "Apprenticeship", labourer: "Labourer", roofer: "Skilled roofer" } as const;
export const EXPERIENCE = { none: "New to roofing", under1: "Under a year", "1to3": "1 to 3 years", "3plus": "Over 3 years" } as const;
export const AGES = { "16-17": "16 to 17", "18-24": "18 to 24", "25+": "25 or over" } as const;
export const HOURS = { full: "Full time", part: "Part time", either: "Full or part time" } as const;
export const START = { now: "Can start now", "2weeks": "Can start in 2 weeks", month: "Can start in a month" } as const;
export const TRAVEL = [10, 20, 30, 50] as const;
export const SKILLS = {
  slating: "Slating", tiling: "Tiling", flat: "Flat roofs (GRP, felt)", lead: "Leadwork", gutters: "Gutters and fascias",
  chimneys: "Chimneys", solar: "Solar panels", scaffold: "Scaffolding", driving: "Van driving", labouring: "General labouring",
} as const;
export const TICKETS = {
  cscs: "CSCS card", licence: "Full driving licence", transport: "Own transport", heights: "Working at height training",
  firstaid: "First aid", nvq: "Roofing NVQ / SVQ",
} as const;
export const STAGES = { shortlist: "Shortlisted", contacted: "Contacted", interview: "Interview", hired: "Hired", not_now: "Not for us" } as const;
export type Stage = keyof typeof STAGES;

/** "Ryan M.": what the feed shows. The full name is on the profile page. */
export const shortName = (a: Pick<Applicant, "name">) => { const [f, ...rest] = a.name.trim().split(/\s+/); const l = rest.at(-1); return l ? `${f} ${l[0].toUpperCase()}.` : f; };
export const firstName = (a: Pick<Applicant, "name">) => a.name.trim().split(/\s+/)[0];
export const initials = (a: Pick<Applicant, "name">) => a.name.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
