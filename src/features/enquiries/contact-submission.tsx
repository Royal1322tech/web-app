import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { getCountryCallingCode } from "libphonenumber-js/max";
import { Icon } from "@/components/ui/icon";
import { ApiError } from "@/lib/api/client";
import { useLocale } from "@/features/localization/locale-provider";
import { contactPhone, validPhoneCountry } from "@/features/agency-registration/lib/phone";
import { classifyContactError, isRetryableContactFailure, newEnquiryKey, submitContactEnquiry, type ContactEnquiryBody, type ContactFailure } from "./contact-enquiry-api";
import styles from "./contact-page.module.css";

export const whatsappUrl = "https://wa.me/201070724143";
export const contactEmail = "royal.travel@royalvacation.online";

interface ContactValues extends FieldValues { name: string; email: string; phone: string; phoneCountry: string; agency: string; subject: string; message: string }
/** Seconds to wait after a 429 without a readable Retry-After (the documented limit is five a minute). */
const FALLBACK_COOLDOWN = 60;
const clock = () => Date.now();

/** The request body from the form: trimmed, blank optional fields left out, the phone as a full number. */
function toBody(values: ContactValues): ContactEnquiryBody {
  const phone = values.phone.trim();
  const parsed = phone && validPhoneCountry(values.phoneCountry) ? contactPhone({ phone, phoneCountry: values.phoneCountry, callingCode: `+${getCountryCallingCode(values.phoneCountry)}` }) : undefined;
  const company = values.agency.trim();
  return {
    name: values.name.trim(),
    email: values.email.trim(),
    subject: values.subject.trim(),
    message: values.message.trim(),
    ...(parsed ? { phone: parsed.number, country: values.phoneCountry.toUpperCase() } : {}),
    ...(company ? { company } : {}),
  };
}

/**
 * Sending one Contact Us enquiry. One request at a time. The Idempotency-Key is kept while the payload
 * is unchanged (so retries can't create a second enquiry) and replaced when anything in it changes.
 * After a 409 the key is never replaced silently: only "Send as a new enquiry" does that.
 */
export function useContactSubmission<T extends ContactValues>(form: UseFormReturn<T>) {
  const { locale } = useLocale();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ kind: ContactFailure; retryAt?: number } | null>(null);
  const [receipt, setReceipt] = useState<{ reference: string } | null>(null);
  const [now, setNow] = useState(clock);
  const pending = useRef(false);
  const submitted = useRef<{ payload: string; key: string } | null>(null);
  const wait = failure?.retryAt ? Math.max(0, Math.ceil((failure.retryAt - now) / 1000)) : 0;
  useEffect(() => {
    if (!wait) return;
    const timer = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(timer);
  }, [wait]);

  async function submit(values: T) {
    if (pending.current || wait > 0) return;
    const body = toBody(values);
    const payload = JSON.stringify(body);
    const key = submitted.current?.payload === payload || failure?.kind === "conflict" && submitted.current ? submitted.current.key : newEnquiryKey();
    submitted.current = { payload, key };
    pending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      setReceipt(await submitContactEnquiry(body, key, { locale: locale === "ar" ? "ar" : "en" }));
    } catch (error) {
      const kind = classifyContactError(error);
      if (kind === "validation") {
        const fields = error instanceof ApiError ? error.fieldErrors : {};
        const map: Record<string, string> = { name: "name", email: "email", phone: "phone", country: "phoneCountry", company: "agency", subject: "subject", message: "message" };
        let first: string | null = null;
        for (const [field, messages] of Object.entries(fields)) {
          const target = map[field];
          const message = messages.find((text) => typeof text === "string" && text.trim());
          if (target && message) { form.setError(target as Path<T>, { type: "server", message }); first ??= target; }
          // An invalid key was never stored: the next attempt gets a fresh one.
          if (field === "idempotency_key") submitted.current = null;
        }
        if (first) form.setFocus(first as Path<T>);
      }
      const retryAt = kind === "rate_limited" ? clock() + (error instanceof ApiError && error.retryAfterSeconds ? error.retryAfterSeconds : FALLBACK_COOLDOWN) * 1000 : undefined;
      setNow(clock());
      setFailure({ kind, retryAt });
      if (!isRetryableContactFailure(kind) && kind !== "conflict" && kind !== "validation") submitted.current = null;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return {
    busy, failure, receipt, wait, submit,
    /** 409: the visitor chose to send the current details as a separate, new enquiry. */
    sendAsNew() { submitted.current = null; setFailure(null); void form.handleSubmit((values) => submit(values))(); },
    /** After a receipt: an empty form and, later, a fresh key. */
    startOver() { submitted.current = null; setFailure(null); setReceipt(null); form.reset(); },
  };
}
export type ContactSubmission = Pick<ReturnType<typeof useContactSubmission>, "busy" | "failure" | "receipt" | "wait" | "sendAsNew" | "startOver">;

type Text = [string, string];
const FAILURES: Record<ContactFailure, Text> = {
  validation: ["Check the highlighted fields and try again.", "تحقق من الحقول المحددة وحاول مرة أخرى."],
  conflict: ["These details don't match the enquiry first sent with this request, so nothing new was stored. Send the original details again, or send these details as a new enquiry.", "هذه البيانات لا تطابق الاستفسار الذي أُرسل أولًا بهذا الطلب، لذلك لم يُحفظ شيء جديد. أرسل البيانات الأصلية مرة أخرى، أو أرسل هذه البيانات كاستفسار جديد."],
  rate_limited: ["Too many enquiries were sent from this connection.", "أُرسلت استفسارات كثيرة من هذا الاتصال."],
  unavailable: ["We couldn't confirm that your enquiry was stored. Your details are kept: send it again, and it won't be duplicated.", "تعذر التأكد من حفظ استفسارك. بياناتك محفوظة: أرسله مرة أخرى ولن يتكرر."],
  network: ["We couldn't reach the server, so we can't confirm that your enquiry was stored. Your details are kept: send it again, and it won't be duplicated.", "تعذر الوصول إلى الخادم، لذلك لا يمكن التأكد من حفظ استفسارك. بياناتك محفوظة: أرسله مرة أخرى ولن يتكرر."],
  unexpected: ["Your enquiry couldn't be sent. Please try again, or contact us on WhatsApp or by email.", "تعذر إرسال استفسارك. يرجى المحاولة مرة أخرى أو التواصل معنا عبر واتساب أو البريد الإلكتروني."],
};

/** Sending, failure (with retry guidance) and the receipt. Text from the API is rendered as text. */
export function ContactSubmitStatus({ submission }: { submission: ContactSubmission }) {
  const { t } = useLocale();
  const { busy, failure, receipt, wait } = submission;
  const heading = useRef<HTMLHeadingElement>(null);
  const reference = receipt?.reference;
  useEffect(() => { if (reference) heading.current?.focus(); }, [reference]);
  if (receipt) return <ContactReceipt reference={receipt.reference} headingRef={heading} onStartOver={submission.startOver} />;
  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">{busy ? t("Sending your enquiry…", "جارٍ إرسال استفسارك…") : ""}</p>
      <div role="alert">
        {failure && (
          <div className={styles.failure} data-contact-failure={failure.kind}>
            <p>
              {t(...FAILURES[failure.kind])}
              {wait > 0 && <> {t("You can try again in", "يمكنك المحاولة مرة أخرى بعد")} <bdi dir="ltr" data-contact-wait>{Math.floor(wait / 60)}:{String(wait % 60).padStart(2, "0")}</bdi></>}
            </p>
            {failure.kind === "conflict" && <button type="button" className="button button--outline" onClick={submission.sendAsNew}>{t("Send as a new enquiry", "أرسل كاستفسار جديد")}</button>}
            {failure.kind !== "validation" && (
              <p className={styles.failureAlt}>{t("You can also reach us on", "يمكنك أيضًا التواصل معنا عبر")} <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">{t("WhatsApp", "واتساب")}</a> {t("or", "أو")} <a href={`mailto:${contactEmail}`}>{t("email", "البريد الإلكتروني")}</a>.</p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** The receipt: what was received (stored for Royal review, nothing more) and the backend's reference. */
function ContactReceipt({ reference, headingRef, onStartOver }: { reference: string; headingRef: React.RefObject<HTMLHeadingElement | null>; onStartOver: () => void }) {
  const { t } = useLocale();
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const copyReference = () => {
    const done = () => setCopy("copied");
    const failed = () => setCopy("failed");
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(reference).then(done, failed);
    else failed();
  };
  useEffect(() => {
    if (copy === "idle") return;
    const timer = setTimeout(() => setCopy("idle"), 3000);
    return () => clearTimeout(timer);
  }, [copy]);
  return (
    <section className={styles.receipt} aria-labelledby="contact-receipt-title" data-contact-state="received">
      <span className={styles.receiptIcon} aria-hidden="true"><Icon name="check" /></span>
      <div className={styles.receiptText} role="status">
        <h2 id="contact-receipt-title" tabIndex={-1} ref={headingRef}>{t("Enquiry received successfully.", "تم استلام الاستفسار بنجاح.")}</h2>
        <p>{t("Your enquiry has been received for Royal review.", "تم استلام استفسارك لمراجعته من فريق رويال.")}</p>
      </div>
      <div className={styles.referenceBox}>
        <span className={styles.referenceLabel} id="contact-reference-label">{t("Enquiry reference", "مرجع الاستفسار")}</span>
        <code className={styles.referenceValue} aria-labelledby="contact-reference-label" data-contact-reference><bdi dir="ltr">{reference}</bdi></code>
        <button type="button" className={`button button--outline ${styles.copyButton}`} onClick={copyReference} data-copy-reference>
          <Icon name={copy === "copied" ? "check" : "copy"} aria-hidden="true" />{copy === "copied" ? t("Copied", "تم النسخ") : t("Copy reference", "نسخ المرجع")}
        </button>
        <span className={styles.copyStatus} role="status" aria-live="polite" data-copy-status={copy}>
          {copy === "copied" ? t("Reference copied to the clipboard.", "تم نسخ المرجع.") : copy === "failed" ? t("Couldn't copy. Select the reference and copy it manually.", "تعذر النسخ. حدّد المرجع وانسخه يدويًا.") : ""}
        </span>
      </div>
      <p className={styles.receiptNote}>{t("Keep this reference if you contact us about this enquiry.", "احتفظ بهذا المرجع إذا تواصلت معنا بخصوص هذا الاستفسار.")}</p>
      <div className={styles.receiptActions}>
        <Link to="/" className="button button--primary" data-back-home><Icon name="home" aria-hidden="true" />{t("Back to Home", "العودة إلى الرئيسية")}</Link>
        <button type="button" className="button button--outline" onClick={onStartOver}>{t("Send another enquiry", "إرسال استفسار آخر")}</button>
      </div>
    </section>
  );
}
