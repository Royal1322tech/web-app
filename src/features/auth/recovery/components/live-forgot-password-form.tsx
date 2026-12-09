import { Link, useLocation } from "react-router-dom";
import { useRef, useState, type FormEvent } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/features/localization/locale-provider";
import { useB2BSession } from "../../b2b-session";
import { classifyRecoveryError, requestPasswordReset } from "../b2b-recovery-api";
import { formatCountdown, useCooldown } from "../use-cooldown";
import { PROFILE_RESET_STATE } from "../recovery-params";
import { RecoveryShell } from "./recovery-shell";
import styles from "../recovery.module.css";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Errors = { email?: string; companyId?: string };

/**
 * Forgot Password with real sign-in: email and company ID, and the backend's generic answer.
 * From the Profile page (router state `from: "profile"` with an active session) the email and company
 * ID come from the verified session, read-only, and sending needs a second, explicit confirmation.
 * The session is untouched here; it ends only when the reset itself succeeds.
 */
export function LiveForgotPasswordForm() {
  const { t } = useLocale();
  const location = useLocation();
  const session = useB2BSession();
  const fromProfile = (location.state as { from?: unknown } | null)?.from === PROFILE_RESET_STATE.from;
  const account = fromProfile && session.status === "active"
    ? { email: session.identity.user.email, companyId: session.identity.company.id.toLowerCase() }
    : null;
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<{ tone: "error"; text: string } | null>(null);
  const [sent, setSent] = useState(false);
  const cooldown = useCooldown();
  const emailRef = useRef<HTMLInputElement>(null);
  const companyRef = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || cooldown.active) return;
    const values = new FormData(event.currentTarget);
    const email = values.get("email")?.toString().trim() ?? "";
    // UUIDs are case-insensitive; the canonical lower-case form is sent.
    const companyId = values.get("companyId")?.toString().trim().toLowerCase() ?? "";
    const next: Errors = {};
    if (!email) next.email = t("Enter your email.", "أدخل البريد الإلكتروني.");
    else if (!emailRef.current?.validity.valid) next.email = t("Enter a valid email address.", "أدخل بريدًا إلكترونيًا صحيحًا.");
    if (!UUID.test(companyId)) next.companyId = t("Enter the company ID from your registration.", "أدخل معرّف الشركة من تسجيلك.");
    setErrors(next);
    setNotice(null);
    if (next.email) return emailRef.current?.focus();
    if (next.companyId) return companyRef.current?.focus();
    if (account && !confirming) {
      setConfirming(true);
      requestAnimationFrame(() => confirmRef.current?.focus());
      return;
    }
    setConfirming(false);
    pending.current = true;
    setBusy(true);
    try {
      await requestPasswordReset({ email, companyId });
      setSent(true);
    } catch (error) {
      const failure = classifyRecoveryError(error);
      if (failure.kind === "invalid_input") {
        const found: Errors = {};
        if (failure.fields.has("email")) found.email = t("Enter a valid email address.", "أدخل بريدًا إلكترونيًا صحيحًا.");
        if (failure.fields.has("company_id")) found.companyId = t("Check the company ID.", "تحقق من معرّف الشركة.");
        setErrors(found);
        if (!Object.keys(found).length) setNotice({ tone: "error", text: t("Check the details and try again.", "تحقق من البيانات وحاول مرة أخرى.") });
      } else if (failure.kind === "rate_limited") {
        cooldown.start(failure.retryAfterSeconds);
        setNotice({ tone: "error", text: t("Too many requests. Please wait before trying again.", "طلبات كثيرة. يرجى الانتظار قبل المحاولة مرة أخرى.") });
      } else if (failure.kind === "unavailable") {
        setNotice({ tone: "error", text: t("Password recovery is temporarily unavailable. Please try again in a few minutes.", "استرداد كلمة المرور غير متاح مؤقتًا. يرجى المحاولة بعد بضع دقائق.") });
      } else if (failure.kind === "network") {
        setNotice({ tone: "error", text: t("We couldn't reach the server. Check your connection and try again.", "تعذر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى.") });
      } else {
        setNotice({ tone: "error", text: t("Your request couldn't be sent. Please try again later.", "تعذر إرسال طلبك. يرجى المحاولة لاحقًا.") });
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <RecoveryShell live title={account ? "Reset password" : "Forgot Your Password?"} backHref={account ? "/profile" : "/login"} backLabel={account ? "Back to profile" : "Back to sign in"}>
      {sent ? (
        <div className={styles.form} data-recovery-state="sent">
          <p role="status" className={`${styles.statePanel} ${styles.statePanelSuccess}`}>
            <Icon name="mail" aria-hidden="true" />
            <span>{t("If the account is eligible, a password reset link will be sent.", "إذا كان الحساب مؤهلًا، فسيتم إرسال رابط إعادة تعيين كلمة المرور.")}</span>
          </p>
          <p className="fine-print">{t("Check your inbox and spam folder. We can't confirm from here that an email was sent. If nothing arrives, check the email and company ID, then request a new link.", "تحقق من بريدك الوارد والرسائل غير المرغوب فيها. لا يمكننا التأكد من هنا من إرسال البريد. إذا لم يصلك شيء، تحقق من البريد ومعرّف الشركة ثم اطلب رابطًا جديدًا.")}</p>
          {account ? (
            <>
              <p className="fine-print">{t("You stay signed in until you set a new password from the link.", "تبقى مسجّلًا للدخول حتى تعيّن كلمة مرور جديدة من الرابط.")}</p>
              <Link to="/profile" className={buttonClass("primary")}>{t("Back to profile", "العودة إلى الملف الشخصي")}</Link>
            </>
          ) : (
            <>
              <Link to="/login" className={buttonClass("primary")}>{t("Back to sign in", "العودة إلى تسجيل الدخول")}</Link>
              <button type="button" className={buttonClass("outline")} onClick={() => setSent(false)}>{t("Use different details", "استخدام بيانات أخرى")}</button>
            </>
          )}
        </div>
      ) : (
        <form noValidate className={styles.form} onSubmit={submit} aria-busy={busy} data-recovery-form="forgot" data-recovery-source={account ? "profile" : undefined}>
          <p className="fine-print">{account
            ? t("We'll email a link to reset your password to your sign-in email. You stay signed in until you set a new password.", "سنرسل رابطًا لإعادة تعيين كلمة المرور إلى بريد تسجيل دخولك. تبقى مسجّلًا للدخول حتى تعيّن كلمة مرور جديدة.")
            : t("Enter the email and company ID you sign in with. If the account is eligible, we'll send a link to reset your password.", "أدخل البريد الإلكتروني ومعرّف الشركة اللذين تسجّل بهما. إذا كان الحساب مؤهلًا، فسنرسل رابطًا لإعادة تعيين كلمة المرور.")}</p>
          <FormField id="recovery-email" label={t("Email", "البريد الإلكتروني")} error={errors.email}>
            <Input id="recovery-email" name="email" type="email" ref={emailRef} required autoComplete="email" dir="ltr" disabled={busy} {...(account ? { value: account.email, readOnly: true } : {})} aria-invalid={!!errors.email} aria-describedby={errors.email ? "recovery-email-error" : undefined} />
          </FormField>
          <FormField id="recovery-company" label={t("Company ID", "معرّف الشركة")} error={errors.companyId}>
            <Input id="recovery-company" name="companyId" ref={companyRef} required autoComplete="off" spellCheck={false} dir="ltr" disabled={busy} {...(account ? { value: account.companyId, readOnly: true } : { placeholder: "e.g. 8f14e45f-ceea-467a-9575-3c4b1f0b5c1a" })} aria-invalid={!!errors.companyId} aria-describedby={["recovery-company-help", errors.companyId ? "recovery-company-error" : ""].filter(Boolean).join(" ")} />
            <p id="recovery-company-help" className="fine-print">{t("The 36-character company ID from your registration confirmation email.", "معرّف الشركة المكوّن من 36 حرفًا في بريد تأكيد تسجيلك.")}</p>
          </FormField>
          {account && confirming ? (
            <div className={`${styles.statePanel} ${styles.confirm}`} role="group" aria-labelledby="recovery-confirm-text" data-recovery-confirm>
              <p id="recovery-confirm-text">{t("Send a password reset link to", "إرسال رابط إعادة تعيين كلمة المرور إلى")} <bdi dir="ltr">{account.email}</bdi>{t("?", "؟")}</p>
              <button type="submit" ref={confirmRef} className={buttonClass("primary")} disabled={busy || cooldown.active}>{busy ? t("Sending…", "جارٍ الإرسال…") : t("Yes, send the link", "نعم، أرسل الرابط")}</button>
              <button type="button" className={buttonClass("outline")} disabled={busy} onClick={() => setConfirming(false)}>{t("Not now", "ليس الآن")}</button>
            </div>
          ) : (
            <Button type="submit" disabled={busy || cooldown.active}>{busy ? t("Sending…", "جارٍ الإرسال…") : t("Send reset link", "إرسال رابط إعادة التعيين")}</Button>
          )}
          <Link to={account ? "/profile" : "/login"} className={buttonClass("outline")}>{t("Cancel", "إلغاء")}</Link>
          <div role="status" aria-live="polite">
            {notice && <p className={styles.notice} role="alert" data-recovery-notice={notice.tone}>{notice.text}</p>}
            {cooldown.active && <p className="fine-print" data-recovery-cooldown>{t("You can try again in", "يمكنك المحاولة مرة أخرى بعد")} <bdi dir="ltr">{formatCountdown(cooldown.seconds)}</bdi></p>}
          </div>
        </form>
      )}
    </RecoveryShell>
  );
}
