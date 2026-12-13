"use server";
// Network feed writes: post a deal or news, end a deal, take a post down, "Useful", and reporting a post to the network.
import { act, fail, no, nextId, type Result } from "../act";
import { DAY } from "../engine";
import type { Db, Org, Post, PostDeal, User } from "../types";
import { announcePost, canPostDeals, canPostNews, checkDeal, MAX_POSTS_A_DAY, postsFor, PostForm } from "./posts";

const okId = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 40;
const find = (db: Db, id: string) => db.posts.find((p) => p.id === id && !p.removed) ?? no("That post has been taken down.");
/** The poster's own people who can post that kind of thing, or the network. */
const mayManage = (p: Post, org: Org, user: User) => org.kind === "platform" || (p.orgId === org.id && (p.kind === "deal" ? canPostDeals(org, user.role) : canPostNews(org, user.role)));

export async function createPost(raw: unknown): Promise<Result> {
  const parsed = PostForm.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the post.");
  const v = parsed.data;
  return act((db, { user, org }, now) => {
    if (v.kind === "deal" && !canPostDeals(org, user.role)) no(org.kind === "supplier" ? "Only the yard manager can post deals." : "Only suppliers post deals.");
    if (v.kind === "news" && !canPostNews(org, user.role)) no("Ask your manager or the office to post this.");
    const t = Date.parse(now);
    if (db.posts.filter((x) => x.orgId === org.id && t - Date.parse(x.createdAt) < DAY).length >= MAX_POSTS_A_DAY) no(`That's ${MAX_POSTS_A_DAY} posts today. Try again tomorrow.`);
    const checked = v.kind === "deal" ? checkDeal(db, org.id, v, t) : undefined;
    if (typeof checked === "string") no(checked);
    const deal = checked as PostDeal | undefined;
    const post: Post = {
      id: nextId(db, "po"), orgId: org.id, by: user.id, byName: user.name, kind: v.kind, title: v.title, body: v.body,
      ...(v.link ? { link: v.link } : {}), createdAt: now, ...(deal ? { deal } : {}), useful: [],
    };
    db.posts.push(post);
    announcePost(db, post, now);
    return post.id;
  });
}

/** The supplier stops a deal today. Orders already placed keep their discount. */
export async function endDeal(id: string): Promise<Result> {
  if (!okId(id)) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    const p = find(db, id);
    const deal = p.deal ?? no("That isn't a deal.");
    if (!mayManage(p, org, user)) no("Only the supplier's manager can end this deal.");
    if (!deal.endedAt) deal.endedAt = now;
  });
}

/** Take a post down (the poster, or the network). A deal's discount still stands for orders placed before. */
export async function removePost(id: string, why?: string): Promise<Result> {
  if (!okId(id) || (why !== undefined && (typeof why !== "string" || why.length > 200))) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    const p = find(db, id);
    if (!mayManage(p, org, user)) no("Only the company that posted this can take it down.");
    p.removed = { at: now, by: user.name, ...(why?.trim() ? { why: why.trim() } : {}) };
    if (org.kind === "platform" && p.orgId !== org.id) {
      const poster = db.orgs.find((o) => o.id === p.orgId);
      if (poster) db.notifications.unshift({ id: nextId(db, "pn"), at: now, orgId: poster.id, text: `D&G Roof Network took down your post "${p.title}"${why?.trim() ? `: ${why.trim()}` : "."}`, href: poster.kind === "supplier" ? "/s/feed" : "/r/feed", level: "warning", readBy: [] });
    }
  });
}

/** One tap per company: "this was useful". Tapping again takes it back. */
export async function toggleUseful(id: string): Promise<Result> {
  if (!okId(id)) return fail("Invalid request.");
  return act((db, { org }, now) => {
    const p = find(db, id);
    if (p.orgId === org.id) no("That's your own post.");
    if (!postsFor(db, org, Date.parse(now)).some((x) => x.id === p.id)) no("That post isn't on your feed any more.");
    p.useful = p.useful.includes(org.id) ? p.useful.filter((x) => x !== org.id) : [...p.useful, org.id];
  });
}

/** Tell the network a post shouldn't be there. The network owner decides. */
export async function reportPost(id: string, why: string): Promise<Result> {
  if (!okId(id) || typeof why !== "string") return fail("Invalid request.");
  const reason = why.trim().slice(0, 200);
  if (reason.length < 3) return fail("Say briefly what's wrong with it.");
  return act((db, { org }, now) => {
    const p = find(db, id);
    if (p.orgId === org.id) no("That's your own post: take it down instead.");
    if ((p.reports ?? []).some((r) => r.orgId === org.id)) no("You've already reported this. The network will look at it.");
    p.reports = [...(p.reports ?? []), { orgId: org.id, at: now, why: reason }];
    for (const pl of db.orgs.filter((o) => o.kind === "platform")) {
      db.notifications.unshift({ id: nextId(db, "pn"), at: now, orgId: pl.id, text: `🚩 ${org.name.replace(/ \(demo\)$/, "")} reported "${p.title}": ${reason}`, href: `/admin/feed?tab=reported#${p.id}`, level: "action", readBy: [] });
    }
  });
}
