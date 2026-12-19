import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { mkdtempSync, rmSync, existsSync } from "fs";
import os from "os";
import path from "path";
import { deleteCv, deleteCvs, newCvKey, readCv, saveCv } from "./cv-files";

const tmp = mkdtempSync(path.join(os.tmpdir(), "cv-test-"));
const env = { ...process.env };
beforeAll(() => { process.env.DATA_DIR = tmp; delete process.env.SUPABASE_URL; });
afterAll(() => { process.env = env; rmSync(tmp, { recursive: true, force: true }); });

describe("CV files (files mode)", () => {
  it("saves, reads back and deletes a CV under the data folder", async () => {
    const key = newCvKey("pdf");
    expect(key).toMatch(/^cv-[a-f0-9]{18}\.pdf$/);
    await saveCv(key, new Uint8Array([1, 2, 3]), "application/pdf");
    expect(existsSync(path.join(tmp, "cv", key))).toBe(true);
    expect([...(await readCv(key))!]).toEqual([1, 2, 3]);
    await deleteCvs([key, "sample"]); // the demo's "sample" key is skipped, not an error
    expect(await readCv(key)).toBeNull();
  });

  it("refuses keys that could reach other files", async () => {
    for (const bad of ["../secret.pdf", "cv-../../x.pdf", "cv-abc.exe", "/etc/passwd", "cv-ABCDEFGHI.pdf"]) {
      await expect(readCv(bad)).rejects.toThrow("Bad CV key");
      await expect(saveCv(bad, new Uint8Array([1]), "application/pdf")).rejects.toThrow("Bad CV key");
    }
    await expect(deleteCv("../../anything")).resolves.toBeUndefined(); // silently ignored
  });
});
