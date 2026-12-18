// Demo data only. The roofing company in the demos was JC Roofing until 18 December 2026; it is now Cairn Campbell.
// Data saved before then gets the new name, id ("cairn", so the quote page is /quote/cairn), job references (CC-512),
// and job prefix, and drops JC's phone number and logo (the blue and white Cairn Campbell logo goes on in lib/store.ts).
// Anyone signed in as a JC user is signed out, because the account ids change (jc-owner → cairn-owner).
import type { Db } from "./types";

const JC_PHONE = "07808 528293";
const JC_LOGO = "/brands/jc-roofing.png";

export function renamedFromJc(d: Db): Db {
  if (!d.orgs?.some((o) => o.id === "jc") || d.orgs.some((o) => o.id === "cairn")) return d;
  const out = JSON.parse(
    JSON.stringify(d)
      .replace(/"jc"/g, '"cairn"').replace(/"jc-/g, '"cairn-').replace(/"org:jc"/g, '"org:cairn"').replace(/\/quote\/jc\b/g, "/quote/cairn")
      .replace(/JC Roofing/g, "Cairn Campbell").replace(/\bJC-(\d)/g, "CC-$1").replace(/\bJC's\b/g, "Cairn's"),
  ) as Db;
  const org = out.orgs.find((o) => o.id === "cairn");
  if (org) {
    org.code = "CC";
    if (org.phone === JC_PHONE) org.phone = "";
    if (org.logo?.src === JC_LOGO) delete org.logo;
  }
  return out;
}
