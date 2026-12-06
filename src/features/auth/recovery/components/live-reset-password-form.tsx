import { Link, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/features/localization/locale-provider";
import { b2bSession } from "../../b2b-session";
import { loginChallenge } from "../../login-challenge";
import { classifyRecoveryError, resetPassword } from "../b2b-recovery-api";
import { checkPassword, passwordMeetsPolicy, PASSWORD_MIN } from "../password-policy";
import { clearRecoveryParams, takeRecoveryParams } from "../recovery-params";
import { formatCountdown, useCooldown } from "../use-cooldown";
import { RecoveryShell } from "./recovery-shell";
import styles from "../recovery.module.css";

type Errors = { password?: string; confirmation?: string };

function PasswordInput({ id, label, error, describedBy, visible, onToggle, ...rest }: { id: string; label: string; error?: string; describedBy?: string; visible: boolean; onToggle: () => void } & React.ComponentProps<"input">) {
  const { t } = useLocale();
  return (
    <FormField id={id} label={label} error={error}>
      <Input
        id={id}
        required
        type={visible ? "text" : "password"}
        autoComplete="new-password"
        aria-invalid={!!error}
        aria-describedby={[describedBy, error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined}
        {...rest}
        endAdornment={
          <button type="button" className="password-toggle" aria-pressed={visible} aria-label={visible ? t("Hide password", "إخفاء كلمة المرور") : t("Show password", "إظهار كلمة المرور")} onClick={onToggle}>
            <Icon name={visible ? "eyeOff" : "eye"} />
          </button>
        }
      />
    </FormField>
  );
}

/**
 * Reset Password with real sign-in. The link's values come from the URL fragment (read once, removed
 * from the address bar at once) and stay in memory; a successful reset clears any stale session and
 * sends the person to sign in. A bad, expired or used link is explained with a way to ask for a new one.
 */
export function LiveResetPasswordForm() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [params, setParams] = useState(() => takeRecoveryParams());
  const [linkInvalid, setLinkInvalid] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [touched, setTouched] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const cooldown = useCooldown();
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const checks = checkPassword(password);

  // Opening another reset link in this tab only changes the fragment (no reload): take the new values and start over.
  useEffect(() => {
    const onHashChange = () => {
      setParams(takeRecoveryParams());
      setLinkInvalid(false);
      setPassword("");
      setConfirmation("");
      setErrors({});
      setNotice(null);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const requirements: [keyof typeof checks, string][] = [
    ["length", t(`At least ${PASSWORD_MIN} characters`, `${PASSWORD_MIN} أحرف على الأقل`)],
    ["mixedCase", t("Upper and lower case letters", "أحرف كبيرة وصغيرة")],
    ["number", t("A number", "رقم")],
    ["symbol", t("A symbol, such as ! or #", "رمز، مثل ! أو #")],
    ["bytes", t("No more than 72 bytes", "لا يزيد عن 72 بايت")],
  ];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || cooldown.active || !params) return;
    setTouched(true);
    const next: Errors = {};
    if (!password) next.password = t("Enter your new password.", "أدخل كلمة المرور الجديدة.");
    else if (!passwordMeetsPolicy(password)) next.password = t("This password doesn't meet all the requirements.", "كلمة المرور هذه لا تستوفي كل المتطلبات.");
    if (!confirmation) next.confirmation = t("Confirm your password.", "أكّد كلمة المرور.");
    else if (confirmation !== password) next.confirmation = t("Passwords must match.", "يجب أن تتطابق كلمتا المرور.");
    setErrors(next);
    setNotice(null);
    if (next.password) return passwordRef.current?.focus();
    if (next.confirmation) return confirmRef.current?.focus();
    pending.current = true;
    setBusy(true);
    try {
      await resetPassword({ email: params.email, companyId: params.companyId, token: params.token, password });
      // Done: forget the link, and any session or sign-in step from before the password changed.
      clearRecoveryParams();
      loginChallenge.clear();
      await b2bSession.signOut();
      navigate("/login", { replace: true, state: { notice: "password-reset" } });
    } catch (error) {
      const failure = classifyRecoveryError(error);
      if (failure.kind === "invalid_link") {
        clearRecoveryParams();
        setPassword("");
        setConfirmation("");
        setLinkInvalid(true);
      } else if (failure.kind === "invalid_input") {
        setErrors({ password: t("The password wasn't accepted. Check the requirements below.", "لم تُقبل كلمة المرور. تحقق من المتطلبات أدناه.") });
        passwordRef.current?.focus();
      } else if (failure.kind === "rate_limited") {
        cooldown.start(failure.retryAfterSeconds);
        setNotice(t("Too many attempts. Please wait before trying again.", "محاولات كثيرة. يرجى الانتظار قبل المحاولة مرة أخرى."));
      } else if (failure.kind === "unavailable") {
        setNotice(t("Password reset is temporarily unavailable. Your password hasn't been changed. Please try again in a few minutes.", "إعادة تعيين كلمة المرور غير متاحة مؤقتًا. لم تتغير كلمة المرور. يرجى المحاولة بعد بضع دقائق."));
      } else if (failure.kind === "network") {
        setNotice(t("We couldn't reach the server, so we can't confirm the change. Check your connection and try again.", "تعذر الوصول إلى الخادم، لذا لا يمكننا تأكيد التغيير. تحقق من اتصالك وحاول مرة أخرى."));
      } else {
        setNotice(t("Your password couldn't be changed. Please try again later.", "تعذر تغيير كلمة المرور. يرجى المحاولة لاحقًا."));
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (!params || linkInvalid) {
    return (
      <RecoveryShell live title="Enter Your New Password" backHref="/login" backLabel="Back to sign in">
        <div className={styles.form} role="alert" data-recovery-state="invalid-link">
          <p className={`${styles.statePanel} ${styles.statePanelError}`}>
            <Icon name="info" aria-hidden="true" />
            <span>{linkInvalid ? t("This reset link is invalid, expired or has already been used.", "رابط إعادة التعيين هذا غير صالح أو منتهي أو سبق استخدامه.") : t("This reset link is incomplete. Open the link from your email again, or request a new one.", "رابط إعادة التعيين هذا غير مكتمل. افتح الرابط من بريدك مرة أخرى أو اطلب رابطًا جديدًا.")}
          </span>
          </p>
          <Link to="/forgot-password" className={buttonClass("primary")}>{t("Request a new link", "طلب رابط جديد")}</Link>
          <Link to="/login" className={buttonClass("outline")}>{t("Back to sign in", "العودة إلى تسجيل الدخول")}</Link>
        </div>
      </RecoveryShell>
    );
  }

  return (
    <RecoveryShell live title="Enter Your New Password" backHref="/login" backLabel="Back to sign in">
      <form noValidate className={styles.form} onSubmit={submit} aria-busy={busy} data-recovery-form="reset">
        <p className="fine-print">{t("Choose a new password for your account. You'll use it the next time you sign in.", "اختر كلمة مرور جديدة لحسابك. ستستخدمها عند تسجيل الدخول في المرة القادمة.")}</p>
        <PasswordInput id="reset-password" ref={passwordRef} label={t("New password", "كلمة المرور الجديدة")} error={errors.password} describedBy="reset-password-policy" visible={showPassword} onToggle={() => setShowPassword(!showPassword)} value={password} disabled={busy}
          onChange={(event) => { setPassword(event.target.value); if (errors.password) setErrors({ ...errors, password: undefined }); }} />
        <ul id="reset-password-policy" className={styles.policy} aria-label={t("Password requirements", "متطلبات كلمة المرور")} data-password-policy>
          {requirements.map(([key, label]) => (
            <li key={key} data-met={checks[key] && password.length > 0 ? "true" : "false"} data-unmet={touched && !checks[key] ? "true" : undefined}>
              <Icon name={checks[key] && password.length > 0 ? "check" : "minus"} aria-hidden="true" />
              <span>{label}<span className="sr-only">{checks[key] && password.length > 0 ? t(" (met)", " (مستوفى)") : t(" (not met yet)", " (غير مستوفى بعد)")}</span></span>
            </li>
          ))}
        </ul>
        <PasswordInput id="reset-password-confirmation" ref={confirmRef} label={t("Confirm password", "تأكيد كلمة المرور")} error={errors.confirmation} visible={showConfirmation} onToggle={() => setShowConfirmation(!showConfirmation)} value={confirmation} disabled={busy}
          onChange={(event) => { setConfirmation(event.target.value); if (errors.confirmation) setErrors({ ...errors, confirmation: undefined }); }} />
        <Button type="submit" disabled={busy || cooldown.active}>{busy ? t("Saving…", "جارٍ الحفظ…") : t("Reset password", "إعادة تعيين كلمة المرور")}</Button>
        <Link to="/login" className={buttonClass("outline")}>{t("Cancel", "إلغاء")}</Link>
        <div role="status" aria-live="polite">
          {notice && <p className={styles.notice} role="alert" data-recovery-notice="error">{notice}</p>}
          {cooldown.active && <p className="fine-print" data-recovery-cooldown>{t("You can try again in", "يمكنك المحاولة مرة أخرى بعد")} <bdi dir="ltr">{formatCountdown(cooldown.seconds)}</bdi></p>}
        </div>
      </form>
    </RecoveryShell>
  );
}
