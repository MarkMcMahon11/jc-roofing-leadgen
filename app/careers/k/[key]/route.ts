import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/lib/store";
import { APPLY_COOKIE } from "@/lib/biz/applicant";

export const dynamic = "force-dynamic";

/** The private link we text an applicant: puts their key on this phone, then opens their application. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  const db = await getDb();
  const ok = /^[A-Za-z0-9_-]{20,64}$/.test(key) && db.applicants.some((a) => a.key === key);
  const res = NextResponse.redirect(new URL(ok ? "/careers/me" : "/careers?gone=1", req.url));
  res.headers.set("Referrer-Policy", "no-referrer");
  if (ok) res.cookies.set(APPLY_COOKIE, key, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  return res;
}
