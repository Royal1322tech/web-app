import { ApiError, apiDownload } from "@/lib/api/client";
import { b2bSession } from "@/features/auth/b2b-session";

/* GET /api/v1/b2b/offline-photos/{id}: private JPEG, PNG or WebP bytes; a Bearer token is required. */
const cache = new Map<string, Promise<string>>();

// Another session (or none) must never see this one's private photos.
b2bSession.subscribe(() => {
  if (b2bSession.getSnapshot().status !== "signed-out") return;
  for (const url of cache.values()) void url.then(URL.revokeObjectURL, () => {});
  cache.clear();
});

export function fetchOfflinePhoto(photoId: string, token: string): Promise<string> {
  const key = `${token}:${photoId}`;
  let url = cache.get(key);
  if (!url) {
    url = apiDownload(`api/v1/b2b/offline-photos/${encodeURIComponent(photoId)}`, { token, accept: "image/jpeg, image/png, image/webp" })
      .then(({ blob, contentType }) => {
        // Only raster images are turned into a URL (never SVG or HTML).
        const type = /^image\/(jpeg|png|webp)\b/i.exec(contentType.trim())?.[0].toLowerCase();
        if (!type) throw new ApiError("invalid_response", 200);
        return URL.createObjectURL(new Blob([blob], { type }));
      });
    cache.set(key, url);
    url.catch(() => cache.delete(key));
  }
  return url;
}
