"use server";
// Inbox writes. Company staff go through act() (signed-in user, their own company); homeowners through their private
// browser key (the same "rl_home" cookie as the rest of the homeowner side). Every send re-checks who may write to whom.
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { act, fail, nextId, no, notify, UserError, type Result } from "../act";
import { mutateDb } from "../store";
import type { Conversation, Db, Party } from "../types";
import { allowed, canUseInbox, convoWith, homeParty, orgParty, parseParty, partyKey, sameParty } from "./inbox";

const MAX_LEN = 1000;
const PER_HOUR = 60; // per sender, against spam on the open demo
const clean = (t: unknown) => (typeof t === "string" ? t.replace(/\r\n/g, "\n").trim().slice(0, MAX_LEN) : "");
const clip = (t: string) => (t.length > 80 ? `${t.slice(0, 77)}…` : t).replace(/\s+/g, " ");

/** Append a message (creating the conversation on first contact) and tell the other side. Returns the conversation id. */
function post(db: Db, from: Party, to: Party, by: string, name: string, text: string, now: string): string {
  const hourAgo = new Date(Date.parse(now) - 3_600_000).toISOString();
  const sent = db.conversations.flatMap((c) => c.messages).filter((m) => sameParty(m.from, from) && m.at > hourAgo).length;
  if (sent >= PER_HOUR) no("That's a lot of messages in an hour. Please wait a little and try again.");
  let c = convoWith(db, from, to);
  if (!c) {
    c = { id: nextId(db, "cv"), a: from, b: to, messages: [], seen: {}, updatedAt: now } satisfies Conversation;
    db.conversations.push(c);
  }
  c.messages.push({ id: nextId(db, "msg"), at: now, from, by, name, text });
  c.seen[partyKey(from)] = now;
  c.updatedAt = now;
  if (to.kind === "org") {
    const dest = db.orgs.find((o) => o.id === to.id);
    const who = from.kind === "org" ? (db.orgs.find((o) => o.id === from.id)?.short ?? "A company") : name;
    if (dest) notify(db, dest.id, `💬 ${who}: ${clip(text)}`, `${dest.kind === "supplier" ? "/s" : "/r"}/inbox?c=${c.id}`, "info", dest.kind === "supplier" ? ["manager", "counter"] : ["owner", "office"]);
  }
  return c.id;
}

/** Company staff: send to another company or a homeowner (by party key, e.g. "org:jc" or "home:h_1"). */
export async function sendMessage(toKey: string, text: string): Promise<Result> {
  const to = typeof toKey === "string" ? parseParty(toKey) : null;
  const body = clean(text);
  if (!to) return fail("Choose who to write to.");
  if (!body) return fail("Write a message first.");
  return act((db, { user, org }, now) => {
    if (!canUseInbox(user.role)) no("Messages are for the office: ask your manager or the office to send it.");
    const me = orgParty(org.id);
    if (!allowed(db, me, to)) no("You can only message companies and customers you deal with.");
    return post(db, me, to, user.id, user.name, body, now);
  });
}

/** Company staff opened a conversation: mark it read for their company. */
export async function markSeen(conversationId: string): Promise<Result> {
  if (typeof conversationId !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    if (!canUseInbox(user.role)) return;
    const c = db.conversations.find((x) => x.id === conversationId);
    const me = orgParty(org.id);
    if (c && (sameParty(c.a, me) || sameParty(c.b, me))) c.seen[partyKey(me)] = now;
  });
}

async function homeKey() { return (await cookies()).get("rl_home")?.value ?? ""; }

/** Homeowner: write to a roofer they asked for work. */
export async function sendHomeMessage(rooferId: string, text: string): Promise<Result> {
  const body = clean(text);
  if (typeof rooferId !== "string" || !rooferId) return fail("Choose a roofer.");
  if (!body) return fail("Write a message first.");
  const k = await homeKey();
  if (!k) return fail("Open your requests on this device first.");
  try {
    const r = await mutateDb((db) => {
      const h = db.homeowners.find((x) => x.key === k);
      if (!h) return { error: "Open your requests on this device first." };
      const me = homeParty(h.id), to = orgParty(rooferId);
      if (!allowed(db, me, to)) return { error: "You can message the roofers you've sent a request to." };
      return { id: post(db, me, to, h.id, h.name.replace(/ \(demo\)$/, ""), body, new Date().toISOString()) };
    });
    if ("error" in r) return fail(r.error!);
    revalidatePath("/", "layout");
    return { ok: true, id: r.id };
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    console.error("[inbox]", e);
    return fail("Couldn't send that. Check your signal and try again.");
  }
}

/** Homeowner opened a conversation: mark it read. */
export async function markSeenHome(conversationId: string): Promise<Result> {
  const k = await homeKey();
  if (!k || typeof conversationId !== "string") return fail("Invalid request.");
  await mutateDb((db) => {
    const h = db.homeowners.find((x) => x.key === k);
    const c = db.conversations.find((x) => x.id === conversationId);
    if (h && c && (sameParty(c.a, homeParty(h.id)) || sameParty(c.b, homeParty(h.id)))) c.seen[partyKey(homeParty(h.id))] = new Date().toISOString();
  });
  return { ok: true };
}
