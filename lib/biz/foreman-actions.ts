"use server";
// Ask Foreman: the app's own figures first; a question it doesn't recognise goes to Claude (only when ANTHROPIC_API_KEY
// is set), which may answer from this person's facts only.
import { getDb } from "../store";
import { who, UserError } from "../act";
import { aiEnabled, answerQuestion } from "../ai";
import { foremanAnswer, foremanFacts, foremanFallback, type ForemanAnswer } from "./foreman";

export type ForemanResult = { ok: true; answer: ForemanAnswer } | { ok: false; error: string };

// Each person gets a few AI answers an hour (per server), so an open demo can't run up an AI bill.
const AI_PER_HOUR = 20;
const aiUse = new Map<string, number[]>();
function aiAllowed(userId: string, now: number) {
  const recent = (aiUse.get(userId) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= AI_PER_HOUR) return false;
  aiUse.set(userId, [...recent, now]);
  return true;
}

export async function askForeman(question: string): Promise<ForemanResult> {
  const q = typeof question === "string" ? question.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  if (!q) return { ok: false, error: "Type a question first." };
  try {
    const db = await getDb();
    const { user, org } = await who(db);
    if (org.kind === "platform") return { ok: false, error: "Foreman answers for a supplier or a roofing company. Open one of them first." };
    const now = Date.now();
    const built = foremanAnswer(db, org, user, q, now);
    if (built) return { ok: true, answer: built };
    if (aiEnabled() && aiAllowed(user.id, now)) {
      try {
        const r = await answerQuestion(foremanFacts(db, org, user, now), q);
        return { ok: true, answer: { text: r.answer, source: "ai", ...(r.figureLabel && r.figureValue ? { figure: { label: r.figureLabel, value: r.figureValue } } : {}) } };
      } catch (e) {
        console.error("[foreman]", e instanceof Error ? e.message : e); // fall back to the built-in answer below
      }
    }
    return { ok: true, answer: foremanFallback(org, user) };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("[foreman]", e);
    return { ok: false, error: "Foreman couldn't answer just now. Try again." };
  }
}
