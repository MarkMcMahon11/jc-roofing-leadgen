import { afterEach, describe, expect, it, vi } from "vitest";

// Which storage the app uses, from the environment it's given.
const load = async () => {
  vi.resetModules();
  return (await import("./store")).storageMode();
};

describe("storage mode", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the database with the Vercel Supabase integration's key name (SUPABASE_SECRET_KEY)", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
    expect(await load()).toBe("database");
  });

  it("still uses the database with a hand-set SUPABASE_SERVICE_ROLE_KEY", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "eyJtest");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(await load()).toBe("database");
  });

  it("falls back to files without a key", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    vi.stubEnv("VERCEL", "");
    expect(await load()).not.toBe("database");
  });
});
