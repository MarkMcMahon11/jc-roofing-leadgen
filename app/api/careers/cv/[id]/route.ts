import { getDb } from "@/lib/store";
import { optionalMe } from "@/lib/auth";
import { clock } from "@/lib/format";
import { findApplicant } from "@/lib/biz/applicant";
import { canManage } from "@/lib/biz/common";
import { companyCanSee } from "@/lib/biz/recruit";
import { CV_TYPE, cvInline } from "@/lib/biz/cv";
import { sampleCvPdf } from "@/lib/biz/sample-cv";
import { readCv } from "@/lib/cv-files";
import type { Applicant } from "@/lib/types";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * An applicant's CV. "/api/careers/cv/mine": the applicant on this phone (their private key). "/api/careers/cv/<id>":
 * the owner or office of a roofing company that may see the application (on the feed, or already involved with them).
 * Nobody else, and never cached. PDFs and photos open in the browser; Word documents download.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let a: Applicant | null | undefined;
  if (id === "mine") {
    a = await findApplicant(await getDb());
  } else {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return notFound();
    const me = await optionalMe();
    if (!me) return new Response("Sign in", { status: 401, headers: { "Cache-Control": "no-store" } });
    if (me.org.kind !== "roofer" || !canManage(me.user.role)) return notFound();
    a = me.db.applicants.find((x) => x.id === id);
    if (a && !companyCanSee(me.db, a, me.org.id, clock())) a = undefined;
  }
  if (!a?.cv) return notFound();
  const cv = a.cv;
  const bytes = cv.sample ? sampleCvPdf(a) : await readCv(cv.key);
  if (!bytes) return notFound();
  const filename = `${a.name} CV${cv.sample ? " (sample)" : ""}.${cv.kind}`.replace(/[^A-Za-z0-9 ._()-]/g, "");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": CV_TYPE[cv.kind],
      "Content-Disposition": `${cvInline(cv.kind) ? "inline" : "attachment"}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}
