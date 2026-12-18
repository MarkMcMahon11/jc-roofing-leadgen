import { describe, expect, it } from "vitest";
import type { Db, Org, Statement } from "../types";
import { sageAuditCsv, sageCustomersCsv, sageMonth, sageRefs, suggestRef } from "./sage";

function st(id: string, rooferId: string, o: Partial<Statement>): Statement {
  return {
    id, supplierId: "s1", rooferId, number: `ST-${id}`, period: "2026-10", createdAt: "2026-11-01T06:00:00Z", status: "sent",
    issuedAt: "2026-11-01T08:00:00Z", dueAt: "2026-12-01", orders: [{ orderId: `o${id}`, date: "2026-10-12", jobRef: "J", siteAddress: "1 High St", items: [], net: 1000 }],
    adjustments: [], chases: [], ...o,
  };
}

function db(statements: Statement[], sage?: Org["sage"]): { d: Db; sup: Org } {
  const sup: Org = { id: "s1", kind: "supplier", name: "Healeys Roofing Supplies", short: "Healeys", town: "Dumfries", phone: "01387 000000", color: "#000", sage };
  const d = {
    orgs: [
      sup,
      { id: "r1", kind: "roofer", name: "Cairn Campbell", short: "Cairn Campbell", town: "Dumfries", phone: "07000 000001", color: "#000" },
      { id: "r2", kind: "roofer", name: "Cairn Campbell & Building", short: "CCB", town: "Lockerbie", phone: "07000 000002", color: "#000" },
      { id: "r3", kind: "roofer", name: "Solway Roofing (demo)", short: "SR", town: "Annan", phone: "", color: "#000" },
      { id: "r4", kind: "roofer", name: "Never Traded Ltd", short: "NT", town: "Castle Douglas", phone: "", color: "#000" },
    ],
    users: [{ id: "u1", orgId: "r1", name: "Jamie", role: "owner" }],
    orders: [{ id: "HR-1", supplierId: "s1", rooferId: "r3" }],
    statements,
  } as unknown as Db;
  return { d, sup };
}

describe("Sage account references", () => {
  it("guesses one from the name, up to 8 capitals", () => {
    expect(suggestRef("Cairn Campbell")).toBe("CAIRNCAM");
    expect(suggestRef("Solway Roofing (demo)")).toBe("SOLWAYRO");
    expect(suggestRef("A1")).toBe("A1");
    expect(suggestRef("—")).toBe("CUSTOMER");
  });

  it("gives every trading company its own, keeps the supplier's saved ones, and skips companies that never traded", () => {
    const { d, sup } = db([st("1", "r1", {}), st("2", "r2", {})]);
    const refs = sageRefs(d, sup);
    expect([...refs.keys()].sort()).toEqual(["r1", "r2", "r3"]); // r3 has an order; r4 nothing
    expect(refs.get("r1")).toEqual({ ref: "CAIRNCAM", saved: false });
    expect(refs.get("r2")).toEqual({ ref: "CAIRNCA2", saved: false }); // same first 8 letters: numbered, not a clash
    const saved = db([st("1", "r1", {}), st("2", "r2", {})], { refs: { r2: "CAIRNCAM" } });
    const again = sageRefs(saved.d, saved.sup);
    expect(again.get("r2")).toEqual({ ref: "CAIRNCAM", saved: true });
    expect(again.get("r1")?.ref).toBe("CAIRNCA2"); // the guess steps around the saved one
  });
});

describe("Sage 50 audit-trail file", () => {
  const month = [
    st("1", "r1", { adjustments: [{ desc: "Returns", amount: -100 }], paidAt: "2026-11-20T10:00:00Z", paidVia: "Bank transfer" }), // £900 + £180 VAT, paid in Nov
    st("2", "r3", { issuedAt: "2026-11-30T23:30:00Z" }), // 30 Nov 23:30 UTC is still November in the UK
    st("3", "r1", { adjustments: [{ desc: "Goodwill", amount: -1200 }] }), // credits more than goods: a credit note
    st("4", "r1", { status: "draft", issuedAt: undefined }), // not sent: never exported
    st("5", "r3", { period: "2026-09", issuedAt: "2026-10-01T08:00:00Z", paidAt: "2026-11-03T09:00:00Z", paidVia: "Cheque" }), // sent Oct, paid Nov
    st("6", "r1", { issuedAt: "2026-12-01T08:00:00Z" }), // December's
  ];

  it("picks statements sent in the month, and payments received in the month", () => {
    const { d } = db(month);
    const m = sageMonth(d, "s1", "2026-11");
    expect(m.invoices.map((s) => s.id)).toEqual(["1", "3", "2"]);
    expect(m.payments.map((s) => s.id)).toEqual(["5", "1"]);
    expect(m.net).toBe(900 + 1000 - 200);
    expect(m.paid).toBe(1200 + 1080);
  });

  it("writes one line per statement and per payment, in Sage's columns, with the supplier's codes", () => {
    const { d, sup } = db(month, { sales: "4010", bank: "1210", refs: { r3: "SOLWAY01" } });
    const lines = sageAuditCsv(d, sup, "2026-11").trim().split("\r\n");
    expect(lines[0]).toBe("Type,Account Reference,Nominal A/C Ref,Department Code,Date,Reference,Details,Net Amount,Tax Code,Tax Amount");
    expect(lines.slice(1)).toEqual([
      "SI,CAIRNCAM,4010,,01/11/2026,ST-1,Trade statement October 2026,900.00,T1,180.00",
      "SC,CAIRNCAM,4010,,01/11/2026,ST-3,Trade statement October 2026,200.00,T1,40.00",
      "SI,SOLWAY01,4010,,30/11/2026,ST-2,Trade statement October 2026,1000.00,T1,200.00",
      "SA,SOLWAY01,1210,,03/11/2026,ST-5,Payment for ST-5 by Cheque,1200.00,T9,0.00",
      "SA,CAIRNCAM,1210,,20/11/2026,ST-1,Payment for ST-1 by Bank transfer,1080.00,T9,0.00",
    ]);
  });

  it("uses Sage's usual codes until the supplier sets its own, and is just headings for an empty month", () => {
    const { d, sup } = db(month);
    expect(sageAuditCsv(d, sup, "2026-12")).toContain("SI,CAIRNCAM,4000,,01/12/2026,ST-6");
    expect(sageAuditCsv(d, sup, "2026-08").trim().split("\r\n")).toHaveLength(1);
  });
});

describe("Sage customer list", () => {
  it("lists trading companies with reference, name, town, contact and phone", () => {
    const { d, sup } = db([st("1", "r1", {})]);
    expect(sageCustomersCsv(d, sup).trim().split("\r\n")).toEqual([
      "Account Reference,Account Name,Street1,Street2,Town,County,Post Code,Contact Name,Telephone",
      "CAIRNCAM,Cairn Campbell,,,Dumfries,,,Jamie,07000 000001",
      "SOLWAYRO,Solway Roofing,,,Annan,,,,",
    ]);
  });
});
