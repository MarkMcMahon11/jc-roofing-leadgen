import "server-only";
// Claude for the jobs rules can't do well: reading a photo of a paper stock book, mapping odd spreadsheet headings,
// and understanding WhatsApp messages. Off unless ANTHROPIC_API_KEY is set — everything has a non-AI fallback.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

export const MODEL = "claude-opus-5-5";
export const aiEnabled = () => !!process.env.ANTHROPIC_API_KEY?.trim();
let client: Anthropic | null = null;
const ai = () => (client ??= new Anthropic());

/** Structured call: returns parsed JSON matching `schema`, or throws a readable error. */
export async function extract<T extends z.ZodType>(schema: T, system: string, content: Anthropic.MessageParam["content"], effort: "low" | "medium" = "low"): Promise<z.infer<T>> {
  try {
    const res = await ai().messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system,
      messages: [{ role: "user", content }],
      output_config: { effort, format: zodOutputFormat(schema) },
    });
    if (res.stop_reason === "refusal") throw new Error("The AI declined to read this. Try a spreadsheet instead.");
    if (!res.parsed_output) throw new Error("The AI couldn't read that clearly. Try a clearer photo or a spreadsheet.");
    return res.parsed_output;
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new Error("The AI is busy. Try again in a minute.");
    if (e instanceof Anthropic.AuthenticationError) throw new Error("The AI key isn't valid. Check ANTHROPIC_API_KEY.");
    if (e instanceof Anthropic.APIError) throw new Error(`AI service error (${e.status}). Try again.`);
    throw e;
  }
}

const StockItems = z.object({
  items: z.array(z.object({
    code: z.string().nullable(), name: z.string(), category: z.string().nullable(), unit: z.string().nullable(),
    qty: z.number().nullable(), price: z.number().nullable(), location: z.string().nullable(), minLevel: z.number().nullable(), vendor: z.string().nullable(),
  })),
});

const READ_SYSTEM = `You read stock lists for a roofing supplies yard in Scotland (slates, tiles, lead, timber, membranes, fixings, rainwater goods).
Extract one entry per stock line. Keep the yard's own item names and codes exactly as written. Use null for anything not shown — never guess quantities or prices.
Quantities are whole numbers in the unit written (e.g. slates, rolls, lengths, bags, kg). Prices are £ per unit if shown. Skip totals, headings and crossed-out lines.`;

export async function readStockPhoto(base64: string, mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif") {
  const r = await extract(StockItems, READ_SYSTEM, [
    { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
    { type: "text", text: "Read every stock line in this photo." },
  ], "medium");
  return r.items;
}

export async function readStockTable(rows: string[][]) {
  const text = rows.slice(0, 400).map((r) => r.join(" | ")).join("\n");
  const r = await extract(StockItems, READ_SYSTEM, [{ type: "text", text: `This table came from the yard's old spreadsheet; the headings may be unusual.\n\n${text}` }]);
  return r.items;
}
