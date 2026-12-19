import { describe, expect, it } from "vitest";
import type { Applicant, Db } from "../types";
import { allowed, applicantParty, orgParty } from "./inbox";
import {
  addSampleCvs, announce, ApplicationForm, automateRecruit, companyCanSee, feedFor, feedStats, interestedIn, isLive, markHired, nearbyRoofers, seedApplicants, setStage, shortName,
} from "./recruit";

const NOW = Date.parse("2026-12-13T10:00:00Z");
const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString();

function applicant(id: string, o: Partial<Applicant> = {}): Applicant {
  return {
    id, key: `key-${id}-0123456789abcdef`, name: "Ryan Murray", phone: "07700900101", email: "", town: "Dumfries", ageBand: "16-17", role: "apprentice",
    experience: "none", skills: [], tickets: [], hours: "full", start: "now", travel: 20, about: "Keen to learn a proper trade, not scared of heights.",
    showPhone: false, status: "open", createdAt: iso(NOW - DAY), updatedAt: iso(NOW - DAY), expiresAt: iso(NOW + 89 * DAY), consentVersion: "x", picks: {}, ...o,
  };
}

function db(applicants: Applicant[] = []): Db {
  return {
    version: 1, rev: 1, seededAt: "", movements: [], purchaseOrders: [], notifications: [], workers: [], timesheets: [], invoices: [], hires: [], leftovers: [], messages: [],
    legalAcceptances: [], dataRequests: [], homeowners: [], serviceRequests: [], heldOrders: [], moneyChecks: [], conversations: [], loginCodes: [], reminderTicks: [],
    vehicles: [], vanServices: [], fines: [], expenses: [], outsideSuppliers: [], outsideOrders: [], statements: [], applicants, posts: [], customers: [], jobs: [], products: [], orders: [],
    orgs: [
      { id: "s1", kind: "supplier", name: "Healeys Roofing Supplies", short: "Healeys", town: "Dumfries", phone: "", color: "#000" },
      { id: "cairn", kind: "roofer", name: "Cairn Campbell", short: "Cairn Campbell", town: "Dumfries", phone: "", color: "#000" },
      { id: "st", kind: "roofer", name: "Stranraer Roofing (demo)", short: "SR", town: "Stranraer", phone: "", color: "#000" },
      { id: "an", kind: "roofer", name: "Annan Roofing", short: "AR", town: "Annan", phone: "", color: "#000" },
    ],
    users: [], counters: { order: 1, po: 1, id: 1 },
  } as unknown as Db;
}
const org = (d: Db, id: string) => d.orgs.find((o) => o.id === id)!;
const convo = (d: Db, aId: string, orgId: string) => d.conversations.push({
  id: `c-${aId}-${orgId}`, a: orgParty(orgId), b: applicantParty(aId), createdAt: iso(NOW), updatedAt: iso(NOW), seen: {},
  messages: [{ id: "m1", at: iso(NOW), from: orgParty(orgId), by: "u1", name: "Jamie", text: "Hi Ryan" }],
} as never);

describe("the application form", () => {
  const good = { name: "Ryan Murray", phone: "07700 900 101", email: "", town: "Dumfries", ageBand: "16-17", role: "apprentice", experience: "none", travel: "20", about: "Keen to learn a proper trade, not scared of heights.", showPhone: false };
  it("accepts a good application and tidies the phone number", () => {
    const p = ApplicationForm.safeParse(good);
    expect(p.success).toBe(true);
    expect(p.data?.phone).toBe("07700900101");
    expect(p.data?.travel).toBe(20);
    expect(p.data?.skills).toEqual([]);
  });
  it("rejects a landline, one name, a made-up distance, a skill we don't list, and a one-line pitch", () => {
    expect(ApplicationForm.safeParse({ ...good, phone: "01387 123456" }).success).toBe(false);
    expect(ApplicationForm.safeParse({ ...good, name: "Ryan" }).success).toBe(false);
    expect(ApplicationForm.safeParse({ ...good, travel: 25 }).success).toBe(false);
    expect(ApplicationForm.safeParse({ ...good, skills: ["hacking"] }).success).toBe(false);
    expect(ApplicationForm.safeParse({ ...good, about: "Hire me" }).success).toBe(false);
  });
  it("shows only the first name and initial on the feed", () => {
    expect(shortName({ name: "Ryan  Murray" })).toBe("Ryan M.");
    expect(shortName({ name: "Cher" })).toBe("Cher");
  });
});

describe("who hears about a new application", () => {
  it("tells roofing companies within the distance the applicant will travel, not suppliers or far-off firms", () => {
    const d = db([applicant("a1")]);
    expect(nearbyRoofers(d, d.applicants[0]).map((o) => o.id).sort()).toEqual(["an", "cairn"]); // Annan ~15 miles, Stranraer ~70
    expect(announce(d, d.applicants[0], iso(NOW))).toBe(2);
    expect(d.notifications.map((n) => n.orgId).sort()).toEqual(["an", "cairn"]);
    expect(d.notifications[0].href).toBe("/r/feed/a1");
    expect(d.notifications[0].text).toContain("Ryan M.");
    expect(d.notifications[0].text).not.toContain("Murray");
  });
});

describe("the network feed", () => {
  it("shows live applications newest first, hides expired ones and ones this company said no to", () => {
    const d = db([
      applicant("a1", { createdAt: iso(NOW - 2 * DAY) }),
      applicant("a2", { name: "Callum Bell", phone: "07700900103", role: "labourer", town: "Annan", createdAt: iso(NOW - DAY) }),
      applicant("a3", { name: "Old Timer", phone: "07700900109", expiresAt: iso(NOW - 1) }),
      applicant("a4", { name: "Not Wanted", phone: "07700900108", createdAt: iso(NOW - 3 * DAY), picks: { cairn: { stage: "not_now", at: iso(NOW), by: "Jamie" } } }),
    ]);
    const feed = feedFor(d, org(d, "cairn"), NOW);
    expect(feed.map((i) => i.a.id)).toEqual(["a2", "a1"]);
    expect(feed[0].kind === "applicant" && feed[0].isNew).toBe(true);
    expect(feedFor(d, org(d, "cairn"), NOW, { role: "labourer" }).map((i) => i.a.id)).toEqual(["a2"]);
    expect(feedFor(d, org(d, "cairn"), NOW, { shortlist: true })).toEqual([]); // "not for us" isn't a shortlist
    expect(feedFor(d, org(d, "st"), NOW).map((i) => i.a.id)).toEqual(["a2", "a1", "a4"]); // another company still sees a4
    expect(feedFor(d, org(d, "st"), NOW, { near: true })).toEqual([]); // Stranraer is too far for both
    expect(isLive(d.applicants[2], NOW)).toBe(false);
    expect(feedStats(d, NOW).looking).toBe(3);
  });

  it("a company's shortlist and stage are its own", () => {
    const d = db([applicant("a1")]);
    setStage(d, d.applicants[0], org(d, "cairn"), "shortlist", "Jamie", iso(NOW), "Good on the phone");
    expect(feedFor(d, org(d, "cairn"), NOW, { shortlist: true }).length).toBe(1);
    expect(feedFor(d, org(d, "an"), NOW, { shortlist: true }).length).toBe(0);
    setStage(d, d.applicants[0], org(d, "cairn"), "interview", "Jamie", iso(NOW));
    expect(d.applicants[0].picks.cairn).toMatchObject({ stage: "interview", note: "Good on the phone" }); // note kept
    setStage(d, d.applicants[0], org(d, "cairn"), null, "Jamie", iso(NOW));
    expect(d.applicants[0].picks.cairn).toBeUndefined();
  });
});

describe("messaging someone on the feed", () => {
  it("any roofing company can write first; the applicant can only answer; suppliers can't", () => {
    const d = db([applicant("a1")]);
    const me = applicantParty("a1");
    expect(allowed(d, orgParty("cairn"), me)).toBe(true);
    expect(allowed(d, orgParty("s1"), me)).toBe(false);
    expect(allowed(d, me, orgParty("cairn"))).toBe(false); // nobody has written yet
    convo(d, "a1", "cairn");
    expect(allowed(d, me, orgParty("cairn"))).toBe(true);
    expect(allowed(d, me, orgParty("an"))).toBe(false);
    d.applicants[0].status = "paused";
    expect(allowed(d, orgParty("cairn"), me)).toBe(true); // already talking: can carry on
    expect(allowed(d, orgParty("an"), me)).toBe(false); // hidden: no new companies
  });
});

describe("hiring", () => {
  it("takes them off the feed, texts them, tells the other interested companies, and shows as network news", () => {
    const d = db([applicant("a1")]);
    convo(d, "a1", "an");
    setStage(d, d.applicants[0], org(d, "cairn"), "shortlist", "Jamie", iso(NOW - DAY));
    expect(interestedIn(d, d.applicants[0]).sort()).toEqual(["an", "cairn"]);
    setStage(d, d.applicants[0], org(d, "cairn"), "hired", "Jamie", iso(NOW));
    const a = d.applicants[0];
    expect(a).toMatchObject({ status: "hired", hiredBy: "cairn" });
    expect(d.messages.some((m) => m.to === "07700900101" && m.body.includes("Congratulations"))).toBe(true);
    expect(d.notifications.filter((n) => n.orgId === "an").map((n) => n.text)).toEqual(["Ryan M. has found work with Cairn Campbell and is off the feed."]);
    expect(d.notifications.some((n) => n.orgId === "cairn")).toBe(false);
    const news = feedFor(d, org(d, "st"), NOW);
    expect(news.map((i) => i.kind)).toEqual(["hired"]);
    expect(feedFor(d, org(d, "st"), NOW + 31 * DAY)).toEqual([]); // news fades after 30 days
  });

  it("when the applicant says a company took them on, that company gets a nudge", () => {
    const d = db([applicant("a1")]);
    markHired(d, d.applicants[0], "an", iso(NOW));
    expect(d.notifications.find((n) => n.orgId === "an")?.text).toContain("says they've taken your job");
    expect(d.messages.length).toBe(0); // they told us themselves: no text back
  });
});

describe("the daily run", () => {
  it("hides applications after 90 days (with a text), and deletes old hidden ones with their messages", () => {
    const d = db([
      applicant("a1", { expiresAt: iso(NOW - 1) }),
      applicant("a2", { name: "Gone Away", phone: "07700900107", status: "paused", updatedAt: iso(NOW - 181 * DAY),
        cv: { key: "cv-0123456789abcdef01.pdf", name: "CV.pdf", kind: "pdf", size: 1000, at: iso(NOW - 181 * DAY) } }),
      applicant("a3", { name: "Still Here", phone: "07700900106", status: "paused", updatedAt: iso(NOW - 10 * DAY) }),
    ]);
    convo(d, "a2", "cairn");
    expect(automateRecruit(d, NOW)).toEqual({ expired: 1, deleted: 1, cvFiles: ["cv-0123456789abcdef01.pdf"] }); // the CV file goes too
    expect(d.applicants.map((a) => [a.id, a.status])).toEqual([["a1", "paused"], ["a3", "paused"]]);
    expect(d.conversations).toEqual([]);
    expect(d.messages.filter((m) => m.to === "07700900101").length).toBe(1);
    expect(automateRecruit(d, NOW)).toEqual({ expired: 0, deleted: 0, cvFiles: [] }); // nothing twice
  });
});

describe("who can open a CV", () => {
  it("any company while it's on the feed; afterwards only companies already involved", () => {
    const d = db([applicant("a1"), applicant("a2", { status: "paused" }), applicant("a3", { status: "hired", hiredBy: "an" })]);
    const [live, hidden, hired] = d.applicants;
    expect(companyCanSee(d, live, "st", NOW)).toBe(true);
    expect(companyCanSee(d, hidden, "st", NOW)).toBe(false);
    convo(d, "a2", "cairn");
    expect(companyCanSee(d, hidden, "cairn", NOW)).toBe(true); // already talking
    hidden.picks.st = { stage: "shortlist", at: iso(NOW), by: "Jamie" };
    expect(companyCanSee(d, hidden, "st", NOW)).toBe(true); // on their list
    expect(companyCanSee(d, hired, "an", NOW)).toBe(true);
    expect(companyCanSee(d, hired, "cairn", NOW)).toBe(false);
    expect(companyCanSee(d, live, "st", Date.parse(live.expiresAt) + 1)).toBe(false); // off the feed after 90 days
  });
});

describe("demo data", () => {
  it("gives the demo people a sample CV, but never real applicants", () => {
    const d = db([applicant("demo1", { key: "demo-applicant-key-0001" }), applicant("real", { key: "a-real-private-key-0123" })]);
    addSampleCvs(d);
    expect(d.applicants[0].cv).toMatchObject({ key: "sample", kind: "pdf", sample: true });
    expect(d.applicants[1].cv).toBeUndefined();
    const before = JSON.stringify(d.applicants[0].cv);
    addSampleCvs(d);
    expect(JSON.stringify(d.applicants[0].cv)).toBe(before); // once only
  });

  it("seeds people looking for work, a shortlist, a conversation and a hire, without real numbers", () => {
    const d = db();
    seedApplicants(d, NOW);
    const live = d.applicants.filter((a) => isLive(a, NOW));
    expect(live.length).toBe(5);
    expect(d.applicants.every((a) => /^07700900\d{3}$/.test(a.phone))).toBe(true); // Ofcom's drama range
    expect(d.applicants.some((a) => a.status === "hired")).toBe(true);
    expect(feedFor(d, org(d, "cairn"), NOW, { shortlist: true }).length).toBeGreaterThanOrEqual(2);
    expect(d.conversations.length).toBeGreaterThanOrEqual(1);
  });
});
