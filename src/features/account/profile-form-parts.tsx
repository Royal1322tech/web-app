import type { ReactNode } from "react";
import { useLocale } from "@/features/localization/locale-provider";
import { PROFILE_LIMITS, type ProfileField } from "./profile-update";
import type { ProfileEditor } from "./use-profile-editor";
import styles from "./account.module.css";

const inputProps: Record<Exclude<ProfileField, "preferred_locale">, React.InputHTMLAttributes<HTMLInputElement>> = {
  name: { dir: "auto", autoComplete: "name", maxLength: PROFILE_LIMITS.name, required: true },
  phone: { type: "tel", inputMode: "tel", autoComplete: "tel", dir: "ltr", maxLength: PROFILE_LIMITS.phone, placeholder: "+20 100 123 4567" },
  display_name: { dir: "auto", autoComplete: "organization", maxLength: PROFILE_LIMITS.display_name },
  employee_count: { inputMode: "numeric", dir: "ltr", maxLength: 10 },
  city: { dir: "auto", autoComplete: "address-level2", maxLength: PROFILE_LIMITS.city },
  address: { dir: "auto", maxLength: PROFILE_LIMITS.address },
};

/** One labelled, validated control of a profile form. */
export function ProfileInput({ editor, field, label, hint }: { editor: ProfileEditor; field: ProfileField; label: string; hint?: string }) {
  const { t } = useLocale();
  const { draft, errors, busy } = editor;
  if (!draft) return null;
  const error = errors[field];
  const id = `profile-${field}`;
  const common = {
    id, name: field, value: draft[field], disabled: busy, "aria-invalid": !!error,
    "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined,
  };
  let control: ReactNode;
  if (field === "preferred_locale") control = (
    <select {...common} className="input" onChange={(event) => editor.change(field, event.target.value)}>
      {!draft[field] && <option value="">{t("Not set", "غير محددة")}</option>}
      <option value="en">English</option>
      <option value="ar">العربية</option>
    </select>
  );
  else if (field === "address") control = <textarea {...common} className="input" dir="auto" rows={3} autoComplete="street-address" maxLength={PROFILE_LIMITS.address} onChange={(event) => editor.change(field, event.target.value)} />;
  else control = <input {...inputProps[field]} {...common} className="input" onChange={(event) => editor.change(field, event.target.value)} />;
  return (
    <div className={`${styles.field} ${field === "address" ? styles.span : ""}`}>
      <label htmlFor={id}>{label} {field === "name" && <small className={styles.required}>{t("Required", "مطلوب")}</small>}</label>
      {control}
      {error ? <span id={`${id}-error`} className="field-error" role="alert">{t(...error)}</span> : hint ? <small id={`${id}-hint`} className={styles.muted}>{hint}</small> : null}
    </div>
  );
}

export function ProfileFormActions({ editor }: { editor: ProfileEditor }) {
  const { t } = useLocale();
  return (
    <div className={`${styles.actions} ${styles.span}`}>
      <button type="submit" className="button button--primary" disabled={editor.busy}>{editor.busy ? t("Saving…", "جارٍ الحفظ…") : t("Save changes", "حفظ التغييرات")}</button>
      <button type="button" className="button button--outline" disabled={editor.busy} onClick={editor.cancel}>{t("Cancel", "إلغاء")}</button>
    </div>
  );
}

export function ProfileSaveNotice({ editor }: { editor: ProfileEditor }) {
  const { t } = useLocale();
  const { notice } = editor;
  return (
    <div role={notice?.tone === "error" ? "alert" : "status"}>
      {notice && <p className={notice.tone === "error" ? styles.error : styles.success} data-profile-notice={notice.tone}>{t(...notice.text)}</p>}
    </div>
  );
}
