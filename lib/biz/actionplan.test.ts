import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import type { Db, Job, User } from "../types";
import { defaultTakeoff } from "./takeoff";
import { defaultScaffold } from "./scaffold";
import { approvePlan, findJobByPlanToken, homeownerSteps, houseForJob, markPlanRead, planFor, planStages, planState, planToken, solarKw, tellScaffoldUp } from "./actionplan";
import { assignCrew } from "./assign";

const NOW = "2027-01-02T10:00:00.000Z";
const setup = () => {
  const db = seedDb(Date.parse(NOW));
  const job = db.jobs.find((j) => j.rooferId === "cairn" && (j.status === "booked" || j.status === "quoted")) as Job;
  const workers = db.workers.filter((w) => w.rooferId === "cairn" && w.active);
  job.crewIds = workers.slice(0, 2).map((w) => w.id);
  job.plan = undefined;
  job.takeoff = { ...defaultTakeoff(), at: NOW, by: "x" };
  job.scaffoldPlan = { ...defaultScaffold(), at: NOW, by: "x" };
  const owner = db.users.find((u) => u.orgId === "cairn" && u.role === "owner") as User;
  return { db, job, workers, owner };
};
const to = (db: Db, reason: string) => db.messages.filter((m) => m.reason === reason);

describe("the action plan", () => {
  it("holds the scaffold parts, the roof materials with names, the order of work and the safety rules", () => {
    const { db, job } = setup();
    const p = planFor(db, job);
    expect(p.scaffold?.parts.length).toBeGreaterThan(10);
    expect(p.materials[0]).toMatchObject({ qty: expect.any(Number), name: expect.not.stringMatching(/^SL-/) });
    expect(p.steps.join(" ")).toMatch(/Membrane from the eaves up/);
    expect(p.safety.join(" ")).toMatch(/asbestos/);
  });

  it("only the owner approves it, and it goes straight to every crew member and the customer", () => {
    const { db, job, owner } = setup();
    const office = { ...owner, id: "o2", role: "office" as const };
    expect(planState(job)).toBe("draft");
    expect(approvePlan(db, job, office, planFor(db, job), "Cairn", NOW)).toMatchObject({ error: expect.stringMatching(/Only the owner/) });
    const r = approvePlan(db, job, owner, planFor(db, job), "Cairn", NOW);
    if ("error" in r) throw new Error(r.error);
    expect(r.sent).toEqual(job.crewIds);
    expect(r.customer).toBe(true);
    const crew = to(db, "action plan");
    expect(crew.length).toBe(job.crewIds.filter((w) => db.workers.find((x) => x.id === w)?.phone).length);
    expect(crew[0].body).toMatch(new RegExp(`Action plan for ${job.ref}.*scaffold \\d+ uprights`));
    const cust = to(db, "action plan (customer)")[0];
    expect(cust.body).toMatch(/here's the plan for the work on your home/);
    expect(cust.body).toContain(`/p/${planToken(job)}`);
    expect(findJobByPlanToken(db, planToken(job))?.id).toBe(job.id);
    expect(planState(job)).toBe("approved");
  });

  it("a change after approval needs approving again; anyone added to the crew later gets it at once", () => {
    const { db, job, owner, workers } = setup();
    approvePlan(db, job, owner, planFor(db, job), "Cairn", NOW);
    const extra = workers[2];
    assignCrew(db, job, [...job.crewIds, extra.id], NOW, "Cairn");
    expect(job.plan!.sent.map((s) => s.workerId)).toContain(extra.id);
    job.scaffoldPlan = { ...job.scaffoldPlan!, eaves: 7.9 };
    expect(planState(job)).toBe("changed");
    expect(markPlanRead(job, job.crewIds[0], NOW)).toBe(false);
    approvePlan(db, job, owner, planFor(db, job), "Cairn", NOW);
    expect(to(db, "action plan (customer)")[0].body).toMatch(/we've updated the plan/);
    expect(markPlanRead(job, job.crewIds[0], NOW)).toBe(true);
    expect(job.plan!.read).toHaveLength(1);
  });

  it("tells the crew when the scaffold is up, and gives the customer plain steps with no parts list or prices", () => {
    const { db, job } = setup();
    tellScaffoldUp(db, job, "Cairn", NOW);
    expect(to(db, "scaffold up")[0]?.body ?? "").toMatch(/green tag.*Ready to start/);
    const steps = homeownerSteps(job, planFor(db, job));
    expect(steps.map((s) => s.title)).toEqual(["Before we start", "Scaffold goes up", "Old roof off", "Membrane and battens", "New slates on", "Finished and tidied", "Scaffold comes down"]);
    expect(JSON.stringify(steps)).not.toMatch(/£|coupler/i);
  });

  it("builds the plan into the 3D model: each stage lists what it needs, for the crew and the customer", () => {
    const { db, job } = setup();
    const p = planFor(db, job);
    const crew = planStages(job, p, "crew");
    expect(crew.scaffold.items.some((i) => i.name === "Base plates")).toBe(true);
    expect(crew.membrane.items[0].name).toMatch(/membrane|Permo/i);
    expect(crew.cover.items[0].qty).toBe(p.materials[0].qty);
    const home = planStages(job, p, "home");
    expect(home.scaffold.items).toEqual([]); // no parts list for the customer
    expect(home.cover.items.length).toBeGreaterThan(0);
    expect(houseForJob(job)).toMatchObject({ form: "detached", storeys: 2, roof: "gable", size: { length: 9, depth: 7.5 } });
  });

  it("solar jobs get brackets, rails, panels and wiring stages, with panels only counted when the size is known", () => {
    const { db, job } = setup();
    job.type = "solar"; job.takeoff = undefined; job.title = "Solar panels 4 kW";
    expect(solarKw(job)).toBe(4);
    const st = planStages(job, planFor(db, job), "crew", 4);
    expect(Object.keys(st)).toEqual(expect.arrayContaining(["scaffold", "hooks", "rails", "panels", "wiring", "done"]));
    expect(st.panels.items[0]).toMatchObject({ name: "Solar panels", qty: 10 });
    expect(planStages(job, planFor(db, job), "crew", null).panels.items).toEqual([]);
    expect(planFor(db, job).steps.join(" ")).toMatch(/MCS-certified installer/);
  });
});
