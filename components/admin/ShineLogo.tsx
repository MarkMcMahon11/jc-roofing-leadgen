/**
 * The logo as the Sign in button's blue, with a slow white-silver shine sweeping across it. Built from two transparent masks
 * (the dark edge and the crisp face) so it stays sharp at any size; the shine is paused for people who prefer reduced motion.
 */
export function ShineLogo({ className = "h-16" }: { className?: string }) {
  return (
    <div role="img" aria-label="Cairn Campbell Roofing" className={`shine-logo ${className}`}>
      <span className="shine-side" />
      <span className="shine-face" />
      <span className="shine-sheen" />
    </div>
  );
}
