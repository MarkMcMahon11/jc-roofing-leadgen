import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { stripJpegMeta } from "./photos";

describe("stripJpegMeta", () => {
  const seg = (marker: number, body: number[]) => [0xff, marker, 0, body.length + 2, ...body];
  const jpeg = Buffer.from([0xff, 0xd8, ...seg(0xe0, [74, 70, 73, 70, 0]), ...seg(0xe1, [69, 120, 105, 102, 0, 0, 1, 2, 3]), ...seg(0xfe, [104, 105]), ...seg(0xdb, [1, 2]), 0xff, 0xda, 9, 9, 9, 0xff, 0xd9]);
  it("drops EXIF (APP1) and comments, keeps JFIF, tables and image data", () => {
    const out = stripJpegMeta(jpeg);
    expect(out.includes(Buffer.from("Exif"))).toBe(false);
    expect(out.includes(Buffer.from("JFIF"))).toBe(true);
    expect([...out.subarray(-6)]).toEqual([0xda, 9, 9, 9, 0xff, 0xd9]);
    expect(out.length).toBe(jpeg.length - 13 - 6);
  });
  it("returns anything it can't parse unchanged", () => {
    const bad = Buffer.from([0xff, 0xd8, 0x00, 0x01]);
    expect(stripJpegMeta(bad)).toBe(bad);
  });
});
