import { useCallback, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { RECEIPT_TYPES } from "./bank-transfer";
import styles from "./bank-transfer.module.css";

/**
 * Chooses the receipt image: tap or browse, or drop it onto the box. It only picks the file; the
 * panel validates it and sends it. The API client can't report upload progress, so sending shows as busy.
 */
export function ReceiptUpload({ file, error, disabled, sending, onChoose }: {
  file: File | null;
  /** Why the last pick was refused. */
  error: string | null;
  disabled: boolean;
  sending: boolean;
  /** Undefined removes the chosen file. */
  onChoose: (file: File | undefined) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  // The preview's object URL lives exactly as long as the image shows this file.
  const preview = useCallback((image: HTMLImageElement | null) => {
    if (!image || !file) return;
    const url = URL.createObjectURL(file);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const size = !file ? "" : file.size < 1024 * 1024
    ? t(`${Math.max(1, Math.round(file.size / 1024))} KB`, `${Math.max(1, Math.round(file.size / 1024))} كيلوبايت`)
    : t(`${(file.size / 1024 / 1024).toFixed(1)} MB`, `${(file.size / 1024 / 1024).toFixed(1)} ميجابايت`);

  return (
    <div
      className={styles.upload}
      data-dragging={dragging || undefined}
      onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const dropped = event.dataTransfer.files[0];
        if (!disabled && dropped) onChoose(dropped);
      }}
    >
      <p className={styles.uploadTitle} id={`${id}-title`}>{t("Transfer receipt", "إيصال التحويل")}</p>
      <input
        ref={input}
        id={`${id}-input`}
        className={styles.fileInput}
        type="file"
        accept={RECEIPT_TYPES.join(",")}
        disabled={disabled}
        tabIndex={file ? -1 : undefined}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
        onChange={(event) => {
          const picked = event.target.files?.[0];
          // Cleared so the same file can be picked again after removing it.
          event.target.value = "";
          if (picked) onChoose(picked);
        }}
      />
      {file ? (
        <div className={styles.chosen} data-receipt-chosen>
          <img ref={preview} alt={t("Preview of the chosen receipt", "معاينة الإيصال المختار")} />
          <div className={styles.chosenText}>
            <strong><bdi>{file.name}</bdi></strong>
            <small>{size}</small>
          </div>
          <div className={styles.chosenActions}>
            <button type="button" className="button button--outline" disabled={disabled} onClick={() => input.current?.click()}><Icon name="upload" aria-hidden="true" />{t("Replace", "استبدال")}</button>
            <button type="button" className="button button--outline" disabled={disabled} onClick={() => onChoose(undefined)}><Icon name="trash" aria-hidden="true" />{t("Remove", "إزالة")}</button>
          </div>
        </div>
      ) : (
        <label className={styles.drop} htmlFor={`${id}-input`} data-invalid={!!error || undefined}>
          <span className={styles.dropIcon} aria-hidden="true"><Icon name="upload" /></span>
          <strong className={styles.dropPointer}>{t("Drag the receipt image here, or browse", "اسحب صورة الإيصال إلى هنا، أو تصفّح")}</strong>
          <strong className={styles.dropTouch}>{t("Tap to choose the receipt image", "اضغط لاختيار صورة الإيصال")}</strong>
        </label>
      )}
      <p className={styles.hint} id={`${id}-hint`}>{t("JPEG, PNG or WebP, up to 5 MB", "JPEG أو PNG أو WebP، حتى 5 ميجابايت")}</p>
      {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
      {sending && (
        <div className={styles.sending} role="status">
          <span aria-hidden="true" />
          {t("Sending your receipt…", "جارٍ إرسال الإيصال…")}
        </div>
      )}
    </div>
  );
}
