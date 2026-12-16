import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { b2bSession } from "@/features/auth/b2b-session";
import { useLocale } from "@/features/localization/locale-provider";
import { ATTACHMENT_ACCEPT, attachmentUrl, fetchTicketAttachment, type TicketAttachment } from "./b2b-support";
import styles from "./support.module.css";
import "@/components/ui/file-field.css";

function fileSize(bytes: number, locale: string) {
  const [value, unit] = bytes < 1024 ? [bytes, "byte"] : bytes < 1024 * 1024 ? [bytes / 1024, "kilobyte"] : [bytes / (1024 * 1024), "megabyte"];
  return new Intl.NumberFormat(locale, { style: "unit", unit, maximumFractionDigits: 1 }).format(value);
}

/** An image of a file held in memory; its object URL lives only as long as this element. */
function BlobImage({ blob, alt }: { blob: Blob; alt: string }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img ref={image} className={styles.preview} alt={alt} data-attachment-preview />;
}

function FileFacts({ name, type, bytes }: { name: string; type: string; bytes: number }) {
  const { locale } = useLocale();
  return (
    <span className={styles.fileFacts}>
      {type === "application/pdf" ? <span className={styles.pdf} data-pdf-indicator>PDF</span> : <Icon name="document" aria-hidden="true" />}
      <span>
        <b><bdi>{name}</bdi></b>
        <small><bdi>{fileSize(bytes, locale)}</bdi></small>
      </span>
    </span>
  );
}

/** The optional file on the new-ticket form: choose, preview, replace and remove. */
export function AttachmentPicker({ id, file, error, disabled, onChange }: { id: string; file: File | null; error?: string; disabled: boolean; onChange: (file: File | null) => void }) {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="form-field" data-ticket-attachment>
      <label htmlFor={id}>{t("Supporting file (optional)", "ملف داعم (اختياري)")}</label>
      <div className="file-field">
        <input
          ref={input} id={id} type="file" accept={ATTACHMENT_ACCEPT} disabled={disabled} aria-invalid={!!error}
          aria-describedby={error ? `${id}-help ${id}-error` : `${id}-help`}
          // Cleared so that choosing the same file again is still a change.
          onChange={(event) => { const next = event.target.files?.[0]; event.target.value = ""; if (next) onChange(next); }}
        />
        <span className="file-field__icon" aria-hidden="true"><Icon name="upload" /></span>
        <span className="file-field__copy">
          <b>{file ? t("Replace file", "استبدال الملف") : t("Choose a file", "اختر ملفًا")}</b>
          <small id={`${id}-help`}>{t("JPG, PNG, WebP or PDF · one file, up to 5 MB", "JPG أو PNG أو WebP أو PDF · ملف واحد حتى ٥ ميغابايت")}</small>
        </span>
      </div>
      {file && (
        <div className={styles.selected} data-selected-file>
          {file.type.startsWith("image/") && <BlobImage blob={file} alt={t("Preview of the selected image", "معاينة الصورة المحددة")} />}
          <div className="file-field__selected">
            <FileFacts name={file.name} type={file.type} bytes={file.size} />
            <button type="button" disabled={disabled} aria-label={t("Remove selected file", "إزالة الملف المحدد")} onClick={() => { onChange(null); input.current?.focus(); }}>
              <Icon name="close" />
            </button>
          </div>
        </div>
      )}
      {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  );
}

/** A ticket's stored file, fetched with the session token and shown or saved from memory only. */
export function TicketAttachmentSection({ attachment }: { attachment: TicketAttachment }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const trusted = attachmentUrl(attachment) !== null;
  const isImage = attachment.mime_type.startsWith("image/");
  const [preview, setPreview] = useState<{ url: string; blob: Blob | null } | null>(null);
  const [downloadFailed, setDownloadFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const current = preview?.url === attachment.url ? preview : null;

  useEffect(() => {
    const token = b2bSession.token();
    if (!isImage || !trusted || !token) return;
    const controller = new AbortController();
    fetchTicketAttachment(attachment, { token, locale: lang, signal: controller.signal })
      .then((blob) => { if (!controller.signal.aborted) setPreview({ url: attachment.url, blob }); })
      .catch(() => { if (!controller.signal.aborted) setPreview({ url: attachment.url, blob: null }); });
    return () => controller.abort();
    // The address identifies the file; a new ticket object with the same file doesn't refetch it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachment.url, attempt]);

  async function download() {
    const token = b2bSession.token();
    if (!token || downloading) return;
    setDownloading(true);
    setDownloadFailed(false);
    try {
      const blob = await fetchTicketAttachment(attachment, { token, locale: lang, download: true });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = attachment.filename;
      link.click();
      // Revoked after the browser has started saving it.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadFailed(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className={styles.attachment} data-ticket-file>
      <h3>{t("Attachment", "المرفق")}</h3>
      {isImage && trusted && (
        current?.blob ? <BlobImage blob={current.blob} alt={t("Attached image", "الصورة المرفقة")} />
          : current ? (
            <p className="field-error" role="alert" data-preview-failed>
              {t("The image preview couldn't be loaded.", "تعذر تحميل معاينة الصورة.")}{" "}
              <button type="button" className="button button--outline" onClick={() => { setPreview(null); setAttempt((value) => value + 1); }}>{t("Retry", "إعادة المحاولة")}</button>
            </p>
          ) : <p className={styles.note} role="status">{t("Loading preview…", "جارٍ تحميل المعاينة…")}</p>
      )}
      <div className={styles.attachmentRow}>
        <FileFacts name={attachment.filename} type={attachment.mime_type} bytes={attachment.size_bytes} />
        {trusted && (
          <button type="button" className="button button--outline" disabled={downloading} onClick={() => { void download(); }}>
            {downloading ? t("Downloading…", "جارٍ التنزيل…") : t("Download", "تنزيل")}
          </button>
        )}
      </div>
      {!trusted && <p className="field-error" role="alert" data-untrusted-attachment>{t("This file's address isn't trusted, so it can't be opened.", "عنوان هذا الملف غير موثوق، لذا لا يمكن فتحه.")}</p>}
      {downloadFailed && <p className="field-error" role="alert" data-download-failed>{t("The file couldn't be downloaded. Please try again.", "تعذر تنزيل الملف. يرجى المحاولة مرة أخرى.")}</p>}
    </div>
  );
}
