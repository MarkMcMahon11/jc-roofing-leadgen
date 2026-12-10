// Liquid backdrop behind every page — adapted from HyperFrames' "aurora-drift" block: three soft, blurred colour
// fields (brand teal, cool sky, deep teal) drift at their own pace and blend like light, under a faint vignette.
// Pure CSS (no canvas), so it runs smoothly on phones; it stands still for anyone who prefers less motion.
export function LiquidBackdrop() {
  return (
    <div aria-hidden className="liquid-backdrop print:hidden">
      <span className="lb-blob lb-a" />
      <span className="lb-blob lb-b" />
      <span className="lb-blob lb-c" />
      <span className="lb-vignette" />
    </div>
  );
}
