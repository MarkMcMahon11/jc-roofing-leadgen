import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import type { Db, Invoice, Job } from "../types";
import {
  amountFor, automateMoney, chaseNow, cisChecklist, cisCsv, cisDeduction, cisMonth, cisPeriod, csvCell, daysOverdue, finalAmount, findInvoiceByToken,
  invoiceNet, invoiceState, invoiceToken, invoiceTotal, invoiceVat, invoicedForJob, lastCisMonth, moneyAlerts, moneyTotals, quickbooksCsv, raiseInvoice, r2, xeroCsv,
} from "./money";

const NOW = Date.parse("2026-10-08T12:00:00Z");
const DAY = 86_400_000;
const fresh = () => seedDb(NOW);
const inv = (o: Partial<Invoice>): Invoice => ({ id: "x1", rooferId: "cairn", jobId: "j", customerId: "c", number: "INV-1", kind: "final", lines: [{ desc: "Work", amount: 1000 }], vat: "standard", issuedAt: "2026-09-01T10:00:00Z", dueAt: "2026-09-15", chases: [], ...o });

describe("VAT maths", () => {
  it("standard adds 20%, reverse charge and none add nothing", () => {
    expect(invoiceVat(inv({}))).toBe(200);
    expect(invoiceTotal(inv({}))).toBe(1200);
    expect(invoiceVat(inv({ vat: "reverse_charge" }))).toBe(0);
    expect(invoiceTotal(inv({ vat: "reverse_charge" }))).toBe(1000);
    expect(invoiceTotal(inv({ vat: "none" }))).toBe(1000);
  });
  it("rounds to pennies", () => {
    const i = inv({ lines: [{ desc: "a", amount: 0.1 }, { desc: "b", amount: 0.2 }, { desc: "c", amount: 333.333 }] });
    expect(invoiceNet(i)).toBe(333.63);
    expect(invoiceVat(i)).toBe(66.73);
    expect(r2(1.005)).toBe(1.01);
  });
});

describe("invoice status", () => {
  it("counts UK days overdue and labels state", () => {
    expect(daysOverdue(inv({}), NOW)).toBe(23);
    expect(invoiceState(inv({}), NOW).kind).toBe("overdue");
    expect(invoiceState(inv({ dueAt: "2026-10-10" }), NOW)).toMatchObject({ kind: "due", days: 2 });
    expect(invoiceState(inv({ paidAt: "2026-09-10T00:00:00Z" }), NOW).kind).toBe("paid");
  });
});

describe("totals", () => {
  it("outstanding, overdue and paid this month add up from the invoices", () => {
    const db = fresh();
    db.invoices = [
      inv({ id: "a" }), // overdue 1200
      inv({ id: "b", dueAt: "2026-10-20", vat: "reverse_charge" }), // due 1000
      inv({ id: "c", paidAt: "2026-10-02T10:00:00Z", issuedAt: "2026-10-01T10:00:00Z" }), // paid this month 1200, VAT this quarter 200
      inv({ id: "d", paidAt: "2026-09-02T10:00:00Z" }), // paid last month
      inv({ id: "e", rooferId: "other" }),
    ];
    const t = moneyTotals(db, "cairn", NOW);
    expect(t).toMatchObject({ outstanding: 2200, overdue: 1200, overdueCount: 1, unpaidCount: 2, paidThisMonth: 1200, vatThisQuarter: 200 });
  });
  it("works on the seeded data", () => {
    const db = fresh();
    const t = moneyTotals(db, "cairn", NOW);
    expect(t.outstanding).toBeGreaterThan(0);
    expect(t.outstanding).toBeGreaterThanOrEqual(t.overdue);
  });
});

describe("raising invoices", () => {
  const setup = () => {
    const db = fresh();
    const job: Job = { ...db.jobs.find((j) => j.rooferId === "cairn")!, id: "jtest", quoteValue: 8000 };
    db.jobs.push(job);
    return { db, job };
  };
  it("deposit defaults to 30%, stage uses its own %, final = quote − already invoiced", () => {
    const { db, job } = setup();
    expect(amountFor(db, job, { kind: "deposit" })).toBe(2400);
    const d = raiseInvoice(db, job, { kind: "deposit", vat: "standard" }, "i-t1", "2026-10-08T10:00:00Z");
    expect(invoiceNet(d)).toBe(2400);
    expect(d.dueAt).toBe("2026-10-15");
    raiseInvoice(db, job, { kind: "stage", pct: 25, vat: "standard" }, "i-t2", "2026-10-08T10:00:00Z");
    expect(invoicedForJob(db, job)).toBe(4400);
    expect(finalAmount(db, job)).toBe(3600);
    const f = raiseInvoice(db, job, { kind: "final", vat: "reverse_charge" }, "i-t3", "2026-10-08T10:00:00Z");
    expect(invoiceNet(f)).toBe(3600);
    expect(invoiceTotal(f)).toBe(3600);
    expect(finalAmount(db, job)).toBe(0);
    expect(() => raiseInvoice(db, job, { kind: "final", vat: "standard" }, "i-t4", "2026-10-08T10:00:00Z")).toThrow();
  });
  it("numbers are sequential and unique", () => {
    const { db, job } = setup();
    const a = raiseInvoice(db, job, { kind: "deposit", vat: "standard" }, "i-n1", "2026-10-08T10:00:00Z");
    const b = raiseInvoice(db, job, { kind: "stage", pct: 10, vat: "standard" }, "i-n2", "2026-10-08T10:00:00Z");
    expect(Number(b.number.slice(4))).toBe(Number(a.number.slice(4)) + 1);
    expect(new Set(db.invoices.map((i) => i.number)).size).toBe(db.invoices.length);
  });
  it("a stage payment never exceeds what's left", () => {
    const { db, job } = setup();
    raiseInvoice(db, job, { kind: "stage", pct: 90, vat: "none" }, "i-s1", "2026-10-08T10:00:00Z");
    expect(amountFor(db, job, { kind: "stage", pct: 50 })).toBe(800);
  });
});

describe("payment chasing", () => {
  const one = (o: Partial<Invoice>) => {
    const db = fresh();
    const c = db.customers.find((x) => x.rooferId === "cairn" && x.phone && x.email)!;
    db.invoices = [inv({ customerId: c.id, ...o })];
    db.messages = [];
    return db;
  };
  it("sends nothing before 7 days overdue", () => {
    const db = one({ dueAt: "2026-10-03" });
    expect(automateMoney(db, NOW)).toBe(0);
    expect(db.messages).toHaveLength(0);
  });
  it("sends the highest stage reached once, with sms + email, and is idempotent", () => {
    const db = one({ dueAt: "2026-09-15" }); // 23 days → stage 14
    expect(automateMoney(db, NOW)).toBe(1);
    expect(db.invoices[0].chases.map((c) => c.stage)).toEqual(["14"]);
    expect(db.messages.map((m) => m.channel).sort()).toEqual(["email", "sms"]);
    expect(automateMoney(db, NOW)).toBe(0);
    expect(automateMoney(db, NOW + DAY)).toBe(0);
    expect(automateMoney(db, NOW + 7 * DAY)).toBe(1); // 30 days
    expect(db.invoices[0].chases.map((c) => c.stage)).toEqual(["14", "30"]);
    expect(db.messages[0].body).toMatch(/final reminder/i);
    expect(automateMoney(db, NOW + 20 * DAY)).toBe(0);
  });
  it("leaves paid invoices alone", () => {
    const db = one({ paidAt: "2026-10-01T00:00:00Z" });
    expect(automateMoney(db, NOW)).toBe(0);
  });
  it("seeded data is already chased up to date", () => {
    const db = fresh();
    automateMoney(db, NOW);
    expect(automateMoney(db, NOW)).toBe(0);
  });
  it("chase now records the stage so the automation does not repeat it", () => {
    const db = one({ dueAt: "2026-09-29" }); // 9 days → stage 7
    expect(chaseNow(db, db.invoices[0], NOW)).toEqual(["sms", "email"]);
    expect(db.invoices[0].chases[0].stage).toBe("7");
    expect(automateMoney(db, NOW)).toBe(0);
  });
});

describe("public link token", () => {
  it("is unguessable-length hex and finds its invoice", () => {
    const db = fresh();
    const i = db.invoices[0];
    const t = invoiceToken(i);
    expect(t).toMatch(/^[a-f0-9]{24}$/);
    expect(findInvoiceByToken(db, t)?.id).toBe(i.id);
    expect(findInvoiceByToken(db, "nope")).toBeUndefined();
    expect(findInvoiceByToken(db, "0".repeat(24))).toBeUndefined();
  });
});

describe("CIS", () => {
  it("deduction rates: gross 0%, net20 20%, net30 30%", () => {
    expect(cisDeduction(1000, "gross")).toBe(0);
    expect(cisDeduction(1000, "net20")).toBe(200);
    expect(cisDeduction(333.33, "net30")).toBe(100);
  });
  it("tax month runs 6th to 5th", () => {
    expect(cisPeriod("2026-10")).toEqual({ from: "2026-09-06", to: "2026-10-05", due: "2026-10-19" });
    expect(cisPeriod("2026-01")).toEqual({ from: "2025-12-06", to: "2026-01-05", due: "2026-01-19" });
    expect(lastCisMonth(NOW)).toBe("2026-10");
    expect(lastCisMonth(Date.parse("2026-10-04T12:00:00Z"))).toBe("2026-09");
  });
  it("labour from timesheets: hours ÷ 8 × day rate, net = gross − deduction", () => {
    const db: Db = fresh();
    db.workers = [{ id: "w1", rooferId: "cairn", name: "Sub One", phone: "", kind: "subcontractor", trade: "Roofer", dayRate: 200, cis: { status: "net20", utr: "1234567890" }, cards: [], active: true },
      { id: "w2", rooferId: "cairn", name: "Employee", phone: "", kind: "employee", trade: "Roofer", dayRate: 150, cards: [], active: true }];
    db.timesheets = [
      { id: "t1", rooferId: "cairn", workerId: "w1", jobId: "j", date: "2026-09-10", clockIn: "2026-09-10T08:00:00Z", clockOut: "2026-09-10T16:00:00Z" },
      { id: "t2", rooferId: "cairn", workerId: "w1", jobId: "j", date: "2026-09-11", clockIn: "2026-09-11T08:00:00Z", clockOut: "2026-09-11T12:00:00Z" },
      { id: "t3", rooferId: "cairn", workerId: "w1", jobId: "j", date: "2026-10-06", clockIn: "2026-10-06T08:00:00Z", clockOut: "2026-10-06T16:00:00Z" }, // next tax month
      { id: "t4", rooferId: "cairn", workerId: "w2", jobId: "j", date: "2026-09-10", clockIn: "2026-09-10T08:00:00Z", clockOut: "2026-09-10T16:00:00Z" },
    ];
    const r = cisMonth(db, "cairn", "2026-10");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ hours: 12, gross: 300, deduction: 60, net: 240 });
    expect(r.totals).toEqual({ gross: 300, materials: 0, total: 300, deduction: 60, net: 240 });
    expect(r.rows[0].problems).toEqual(["No HMRC verification number on file: verify before paying"]);
  });
  it("materials the subcontractor bought are paid in full: CIS comes off labour only", () => {
    const db: Db = fresh();
    db.workers = [{ id: "w1", rooferId: "cairn", name: "Sub One", phone: "07700900123", kind: "subcontractor", trade: "Roofer", dayRate: 200, cis: { status: "net20", utr: "1234567890", verification: "V1234567890" }, cards: [], active: true }];
    db.timesheets = [{ id: "t1", rooferId: "cairn", workerId: "w1", jobId: "j", date: "2026-09-10", clockIn: "2026-09-10T08:00:00Z", clockOut: "2026-09-10T16:00:00Z" }];
    db.cisMonths = [{ orgId: "cairn", month: "2026-10", materials: [{ workerId: "w1", amount: 150 }], sent: [] }];
    const r = cisMonth(db, "cairn", "2026-10");
    expect(r.rows[0]).toMatchObject({ gross: 200, materials: 150, total: 350, deduction: 40, net: 310, problems: [] });
    expect(cisCsv(db, "cairn", "2026-10")).toContain("Sub One,1234567890,V1234567890,net20,8,200,150,350,20%,40,310");
  });
  it("the checklist and the reminders stop once the return is filed and paid", () => {
    const db: Db = fresh();
    const org = db.orgs.find((o) => o.id === "cairn")!;
    db.workers = [{ id: "w1", rooferId: "cairn", name: "Sub One", phone: "", kind: "subcontractor", trade: "Roofer", dayRate: 200, cis: { status: "net20", utr: "" }, cards: [], active: true }];
    db.timesheets = [{ id: "t1", rooferId: "cairn", workerId: "w1", jobId: "j", date: "2026-09-10", clockIn: "2026-09-10T08:00:00Z", clockOut: "2026-09-10T16:00:00Z" }];
    const at = Date.parse("2026-10-10T09:00:00Z");
    const cis = (a: ReturnType<typeof moneyAlerts>) => a.filter((x) => x.href.startsWith("/r/money/cis"));
    expect(cis(moneyAlerts(db, "cairn", at)).map((x) => x.level)).toEqual(["action", "warning"]); // due, and Sub One has no UTR
    const steps = cisChecklist(db, org, "2026-10", at);
    expect(steps.find((x) => x.key === "records")!.done).toBe(false);
    expect(steps.find((x) => x.key === "filed")!.done).toBe(false);
    db.cisMonths = [{ orgId: "cairn", month: "2026-10", materials: [], sent: [], filedAt: "2026-10-12T09:00:00Z", paidAt: "2026-10-12T09:05:00Z" }];
    expect(cis(moneyAlerts(db, "cairn", at))).toEqual([]);
    expect(cisChecklist(db, org, "2026-10", at).find((x) => x.key === "paid")!.done).toBe(true);
  });
});

describe("exports and alerts", () => {
  it("Xero CSV has the import headers and tax types", () => {
    const db = fresh();
    const x = xeroCsv(db, "cairn");
    expect(x.split("\r\n")[0]).toBe("*ContactName,EmailAddress,*InvoiceNumber,*InvoiceDate,*DueDate,Description,*Quantity,*UnitAmount,*AccountCode,*TaxType");
    expect(x).toContain("20% (VAT on Income)");
    expect(x).toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(quickbooksCsv(db, "cairn").split("\r\n")[0]).toContain("InvoiceNo,Customer");
  });
  it("CSV cells neutralise formulas and quote commas", () => {
    expect(csvCell("=HYPERLINK()")).toBe("'=HYPERLINK()");
    expect(csvCell('a, "b"')).toBe('"a, ""b"""');
    expect(csvCell(-5)).toBe("-5");
  });
  it("alerts flag overdue invoices", () => {
    const db = fresh();
    db.invoices.push(inv({ id: "ov", rooferId: "cairn" }));
    const a = moneyAlerts(db, "cairn", NOW);
    expect(a.some((x) => x.level === "warning" && x.href.startsWith("/r/money"))).toBe(true);
  });
});
