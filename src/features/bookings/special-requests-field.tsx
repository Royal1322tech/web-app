import { useId, useRef, useState, type ClipboardEvent } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { DISCLAIMER } from "@/features/bookings/live/special-requests-card";
import {
  REQUEST_PRESETS,
  SPECIAL_REQUESTS_LIMIT,
  acceptCustom,
  codePoints,
  pasteCustom,
  specialRequestsCount,
  togglePreset,
  type SpecialRequestsValue,
} from "./special-request-presets";
import styles from "./special-requests-field.module.css";

/**
 * Special requests in Guest Details: preset chips (several at a time; King size bed and Twin beds
 * exclude each other), optional own text, one live total counter and the availability disclaimer.
 * Nothing is sent from here; the booking draft action sends the combined text.
 */
export function SpecialRequestsField({ value, onChange, errors = [], disabled = false, textareaId }: {
  value: SpecialRequestsValue;
  onChange: (next: SpecialRequestsValue) => void;
  /** The API's messages for errors.special_requests (all of them), or a local check. */
  errors?: string[];
  disabled?: boolean;
  /** So the form can move focus here when the request needs fixing. */
  textareaId?: string;
}) {
  const { t, locale } = useLocale();
  const id = useId();
  const area = textareaId ?? `${id}-custom`;
  const textarea = useRef<HTMLTextAreaElement>(null);
  // Why the last action didn't (fully) apply; cleared by the next successful change. Existing text is
  // never shortened: an addition that doesn't fit is refused, or (a paste) only its start is added.
  type Notice = { kind: "preset" | "limit" | "paste-none" } | { kind: "paste"; added: number; left: number };
  const [notice, setNotice] = useState<Notice | null>(null);
  const count = specialRequestsCount(value);
  const describedBy = [`${id}-count`, `${id}-note`, errors.length ? `${id}-errors` : "", notice ? `${id}-notice` : ""].filter(Boolean).join(" ");

  const choose = (preset: (typeof REQUEST_PRESETS)[number]["id"]) => {
    const next = togglePreset(value, preset);
    if (!next) { setNotice({ kind: "preset" }); return; }
    setNotice(null);
    onChange(next);
  };
  const type = (custom: string) => {
    const next = acceptCustom(value, custom);
    if (next) { setNotice(null); onChange(next); } else setNotice({ kind: "limit" });
  };
  const paste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const text = event.clipboardData.getData("text/plain");
    const element = event.currentTarget;
    const result = pasteCustom(value, text, element.selectionStart, element.selectionEnd);
    // A paste that fits entirely goes through as usual.
    if (result && !result.shortened) { setNotice(null); return; }
    event.preventDefault();
    if (!result) { setNotice({ kind: "paste-none" }); return; }
    const kept = codePoints(value.custom) - codePoints(value.custom.slice(element.selectionStart, element.selectionEnd));
    const added = codePoints(result.value.custom) - kept;
    onChange(result.value);
    setNotice({ kind: "paste", added, left: codePoints(text) - added });
    requestAnimationFrame(() => textarea.current?.setSelectionRange(result.caret, result.caret));
  };

  return (
    <section className={styles.section} aria-labelledby={`${id}-title`} data-special-requests>
      <div className={styles.head}>
        <h4 id={`${id}-title`}>{t("Special requests", "الطلبات الخاصة")}</h4>
        <span className={styles.optional}>{t("Optional", "اختياري")}</span>
      </div>
      <div className={styles.chips} role="group" aria-label={t("Request options", "خيارات الطلب")} data-request-presets>
        {REQUEST_PRESETS.map((preset) => {
          const selected = value.presets.includes(preset.id);
          return (
            <button key={preset.id} type="button" className={styles.chip} aria-pressed={selected} disabled={disabled} data-preset={preset.id} onClick={() => choose(preset.id)}>
              <Icon name={selected ? "check" : "plus"} aria-hidden="true" />
              <span lang={locale}>{locale === "ar" ? preset.ar : preset.en}</span>
            </button>
          );
        })}
      </div>
      <div className={styles.custom}>
        <label htmlFor={area}>{t("Additional requests (optional)", "طلبات إضافية (اختياري)")}</label>
        <textarea
          ref={textarea}
          id={area}
          className="input"
          rows={3}
          dir="auto"
          disabled={disabled}
          value={value.custom}
          aria-invalid={errors.length > 0}
          aria-describedby={describedBy}
          onChange={(event) => type(event.target.value)}
          onPaste={paste}
          data-requests-custom
        />
        <div className={styles.meta}>
          <span id={`${id}-notice`} className={styles.notice} aria-live="polite" data-requests-notice={notice?.kind}>
            {notice?.kind === "preset" ? t("Shorten your additional request to select more options.", "اختصر الطلب الإضافي لتتمكن من تحديد اختيارات أخرى.")
              : notice?.kind === "limit" ? t(`You've reached the ${SPECIAL_REQUESTS_LIMIT}-character limit. Remove some text or options to add more.`, `وصلت إلى حد ${SPECIAL_REQUESTS_LIMIT} حرفًا. احذف بعض النص أو الخيارات لإضافة المزيد.`)
              : notice?.kind === "paste-none" ? t(`The pasted text wasn't added: there's no room left within ${SPECIAL_REQUESTS_LIMIT} characters.`, `لم يُضف النص الملصق: لا توجد مساحة متبقية ضمن ${SPECIAL_REQUESTS_LIMIT} حرفًا.`)
              : notice?.kind === "paste" ? t(`Only the first ${notice.added} characters of the pasted text fit; ${notice.left} weren't added. Your existing text is unchanged.`, `أُضيف أول ${notice.added} حرفًا فقط من النص الملصق ولم يُضف ${notice.left}. نصك الحالي لم يتغير.`) : ""}
          </span>
          <span id={`${id}-count`} className={styles.count} data-requests-count data-full={count >= SPECIAL_REQUESTS_LIMIT || undefined}>
            <bdi dir="ltr">{count}/{SPECIAL_REQUESTS_LIMIT}</bdi><span className="sr-only"> {t("characters", "حرفًا")}</span>
          </span>
        </div>
        {errors.length > 0 && (
          <ul id={`${id}-errors`} className={styles.errors} role="alert" data-requests-error>
            {errors.map((message) => <li key={message} className="field-error">{message}</li>)}
          </ul>
        )}
      </div>
      <p id={`${id}-note`} className={styles.disclaimer} data-special-requests-disclaimer>
        <Icon name="info" aria-hidden="true" />
        <span>{t(...DISCLAIMER)}</span>
      </p>
    </section>
  );
}
