// A homeowner's photos of the problem, as thumbnails that open full size. Served by /api/request-photo, which checks
// the viewer is the homeowner, one of the roofers it was sent to, or the system owner.
import type { ServiceRequest } from "@/lib/types";

export function RequestPhotos({ req, small = false }: { req: ServiceRequest; small?: boolean }) {
  if (!req.photos?.length) return null;
  return (
    <ul className={`grid gap-2 ${small ? "grid-cols-4 sm:grid-cols-6" : "grid-cols-3 sm:grid-cols-6"}`} aria-label="Photos of the problem">
      {req.photos.map((p, i) => {
        const src = `/api/request-photo/${req.id}/${p.key}`;
        return (
          <li key={p.key}>
            <a href={src} target="_blank" rel="noopener" className="block aspect-square overflow-hidden rounded-xl ring-1 ring-edge hover:ring-2 hover:ring-brand" aria-label={`Open photo ${i + 1} full size`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- private photo behind an access check, not optimisable */}
              <img src={src} alt={`Photo ${i + 1} of the problem`} loading="lazy" className="size-full object-cover" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
