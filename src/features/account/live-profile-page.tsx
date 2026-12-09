import { useId } from "react";
import { Link } from "react-router-dom";
import { buttonClass } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PROFILE_RESET_STATE } from "@/features/auth/recovery/recovery-params";
import { useB2BSession } from "@/features/auth/b2b-session";
import type { B2BIdentity } from "@/features/auth/b2b-auth-api";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import { CompanyCard } from "./company-card";
import { ProfileFormActions, ProfileInput, ProfileSaveNotice } from "./profile-form-parts";
import { PERSONAL_FIELDS } from "./profile-update";
import { useProfileEditor } from "./use-profile-editor";
import styles from "./account.module.css";

const roleLabel = (role: string, t: (en: string, ar: string) => string) =>
  ({ company_admin: t("Company administrator", "مسؤول الشركة"), company_employee: t("Employee", "موظف") } as Record<string, string>)[role] ?? role.replace(/_/g, " ");

/**
 * My Profile with real sign-in. Name and phone, and (for company administrators) a few company fields,
 * are saved with PATCH /b2b/me; the rest is shown read-only.
 */
export function LiveProfilePage() {
  const { t } = useLocale();
  const session = useB2BSession();
  if (session.status !== "active") {
    return <Workspace title={t("My Profile", "ملفي الشخصي")}><p className={styles.muted} role="status">{t("Loading your profile…", "جارٍ تحميل ملفك الشخصي…")}</p></Workspace>;
  }
  return <Profile identity={session.identity} />;
}

function Profile({ identity }: { identity: B2BIdentity }) {
  const { t } = useLocale();
  const titleId = useId();
  const editor = useProfileEditor(identity, PERSONAL_FIELDS);
  const editing = !!editor.draft;
  const { user, company, membership } = identity;
  const initials = user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const notProvided = t("Not provided", "غير متوفر");

  const fact = (label: string, value: string | number | undefined, ltr = false) => (
    <div key={label}><dt>{label}</dt><dd>{value === undefined || value === "" ? <span className={styles.muted}>{notProvided}</span> : <bdi dir={ltr ? "ltr" : undefined}>{value}</bdi>}</dd></div>
  );

  return (
    <Workspace title={t("My Profile", "ملفي الشخصي")}>
      <div className={styles.page} data-live-profile>
        <section className={`workspace-card ${styles.overview}`} aria-label={t("Profile summary", "ملخص الملف الشخصي")}>
          <div className={styles.avatar} aria-hidden="true">{initials}</div>
          <div className={styles.identity}>
            <h2 data-profile-name><bdi>{user.name}</bdi></h2>
            <p><bdi dir="ltr">{user.email}</bdi></p>
            <p className={styles.badges}>
              <span className={styles.badge}>{roleLabel(membership.role, t)}</span>
              <span className={styles.badgeMuted}><bdi>{company.displayName || company.name}</bdi></span>
            </p>
          </div>
        </section>

        <div className={styles.columns}>
          <section className={`workspace-card ${styles.card}`} aria-labelledby={titleId} data-profile-form>
            <div className={styles.cardHead}>
              <h2 id={titleId} className={styles.cardTitle}><Icon name="user" aria-hidden="true" />{t("Personal details", "البيانات الشخصية")}</h2>
              {!editing && <button type="button" className="button button--outline" onClick={editor.start}>{t("Edit", "تعديل")}</button>}
            </div>
            {editing ? (
              <form noValidate onSubmit={editor.save} aria-busy={editor.busy} className={styles.form}>
                <ProfileInput editor={editor} field="name" label={t("Full name", "الاسم الكامل")} />
                <ProfileInput editor={editor} field="phone" label={t("Phone", "الهاتف")} hint={t("Include the country code.", "أضف رمز الدولة.")} />
                <ProfileFormActions editor={editor} />
              </form>
            ) : (
              <dl className={styles.facts}>
                {fact(t("Full name", "الاسم الكامل"), user.name)}
                {fact(t("Phone", "الهاتف"), user.phone, true)}
              </dl>
            )}
            <ProfileSaveNotice editor={editor} />
          </section>

          <section className={`workspace-card ${styles.card}`} aria-labelledby={`${titleId}-account`}>
            <div className={styles.cardHead}>
              <h2 id={`${titleId}-account`} className={styles.cardTitle}><Icon name="lock" aria-hidden="true" />{t("Sign-in and access", "تسجيل الدخول والصلاحيات")}</h2>
              <span className={styles.readOnly}>{t("Read only", "للعرض فقط")}</span>
            </div>
            <dl className={styles.facts}>
              {fact(t("Email", "البريد الإلكتروني"), user.email, true)}
              {fact(t("Role", "الدور"), roleLabel(membership.role, t))}
            </dl>
            <p className={styles.muted}>{t("Your email is your sign-in and can't be changed online.", "بريدك الإلكتروني هو بيانات دخولك ولا يمكن تغييره عبر الإنترنت.")}</p>
            <Link to="/forgot-password" state={PROFILE_RESET_STATE} className={`${buttonClass("outline")} ${styles.resetPassword}`} data-profile-reset-password>{t("Reset password", "إعادة تعيين كلمة المرور")}</Link>
          </section>
        </div>

        <CompanyCard identity={identity} />
      </div>
    </Workspace>
  );
}
