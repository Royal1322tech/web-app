import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { b2bSession } from "@/features/auth/b2b-session";
import { useLocale } from "@/features/localization/locale-provider";
import { fetchOfflinePhoto } from "../api/offline-photos";
import styles from "./offline.module.css";

/*
 * A private offline photo: downloaded with the company token and shown from a blob URL. It loads only
 * when near the screen (the endpoint is limited to 30 requests a minute) and is kept for the session.
 */
export function OfflinePhoto({ photoId, alt = "", eager = false }: { photoId: string | null; alt?: string; eager?: boolean }) {
  const { t } = useLocale();
  const holder = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(eager || typeof IntersectionObserver === "undefined");
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null);
  const current = loaded?.id === photoId ? loaded : null;

  useEffect(() => {
    if (near || !holder.current) return;
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) setNear(true); }, { rootMargin: "200px" });
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near || !photoId) return;
    let ignored = false;
    const token = b2bSession.token();
    if (!token) return;
    fetchOfflinePhoto(photoId, token)
      .then((url) => { if (!ignored) setLoaded({ id: photoId, url }); })
      .catch(() => { if (!ignored) setLoaded({ id: photoId, url: null }); });
    return () => { ignored = true; };
  }, [near, photoId]);

  if (photoId && current?.url) return <img className={styles.photo} src={current.url} alt={alt} decoding="async" data-offline-photo={photoId} />;
  const missing = !photoId || (current !== null && !current.url);
  return (
    <span ref={holder} className={styles.photoPlaceholder} data-image-missing={missing || undefined}>
      <Icon name="building" aria-hidden="true" />
      {missing && <span>{t("No photo provided", "لم تُقدَّم صورة")}</span>}
    </span>
  );
}
