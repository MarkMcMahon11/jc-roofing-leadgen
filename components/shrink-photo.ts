/** Shrink a phone photo to ~1280 px JPEG (fast on site signal, fits the upload limit). */
export async function shrinkPhoto(f: File): Promise<{ b64: string; url: string }> {
  const img = await createImageBitmap(f);
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.8);
  return { b64: url.split(",")[1] ?? "", url };
}
