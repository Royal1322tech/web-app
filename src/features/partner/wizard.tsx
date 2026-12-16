import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { useLocale } from "@/features/localization/locale-provider";
import { countryName } from "./data";
import { domId, FieldView, flowBinding, ListEditor } from "./fields";
import styles from "./partner.module.css";
import { partner, usePartner } from "./store";
import { stepErrors } from "./validate";
import type { Application, Bi, Errors, FieldDef, FlowData, FlowKey, Item, StepDef, Values } from "./types";

export function PartnerShell({ title, heroTitle, heroText, children }: { title: string; heroTitle: string; heroText: string; children: ReactNode }) {
  const { t } = useLocale();
  const trail = [{ to: "/transportation", label: t("Transportation", "خدمات النقل") }, { to: "/transportation/add-your-car", label: t("Add Your Car", "أضف سيارتك") }];
  return (
    <CatalogShell title={title} trail={title === trail[1].label ? trail.slice(0, 1) : trail}>
      <div className={styles.page}>
        <div className={styles.hero} data-partner-hero><h1>{heroTitle}</h1><p>{heroText}</p></div>
        <div className={styles.container}>{children}</div>
      </div>
    </CatalogShell>
  );
}

/* ---------- Review ---------- */
function useDisplay() {
  const { t, locale } = useLocale();
  const language = locale === "ar" ? "ar" : "en";
  return (field: FieldDef, value: string, fileCount: number, fileNames: string, values: Values): ReactNode => {
    if (field.type === "file") return fileCount ? (field.sensitive ? t(`${fileCount} file(s) attached`, `${fileCount} ملف مرفق`) : <bdi>{fileNames}</bdi>) : "—";
    if (!value) return "—";
    if (field.type === "checkbox") return t("Yes", "نعم");
    if (field.type === "country") return countryName(value, language);
    if (field.options) return value.split(",").map((item) => { const option = field.options?.find((entry) => entry.value === item); return option ? t(option.label.en, option.label.ar) : item; }).join(t(", ", "، "));
    // Only long numbers show their last four digits; names and dates are hidden completely.
    if (field.sensitive) return <bdi dir="ltr">{/\d{4}$/.test(value.replace(/\s/g, "")) && value.length > 4 ? `•••• ${value.replace(/\s/g, "").slice(-4)}` : "••••"}</bdi>;
    return <bdi dir={field.type === "phone" ? "ltr" : undefined}>{field.type === "phone" ? `${values[`${field.id}Dial`] || "+20"} ${value}` : value}</bdi>;
  };
}
/** Read-only summary of earlier steps, with sensitive values masked. */
export function ReviewSections({ steps, data, onEdit }: { steps: StepDef[]; data: FlowData; onEdit: (step: number) => void }) {
  const { t, locale } = useLocale();
  const display = useDisplay();
  const rows = (fields: FieldDef[], values: Values, prefix: string) => fields.filter((field) => field.type !== "heading" && field.type !== "note").map((field) => {
    const files = data.files[prefix + field.id] ?? [];
    return <div key={field.id} data-field={field.id}><dt>{field.icon && <Icon name={field.icon} aria-hidden="true" />}{t(field.label.en, field.label.ar)}</dt><dd>{display(field, values[field.id] ?? "", files.length, files.map((file) => file.name).join(", "), values)}</dd></div>;
  });
  return (
    <>
      {steps.map((step, index) => {
        const lists = step.lists?.(data.values) ?? [];
        return (
          <section key={step.title.en} className={styles.review} data-review={index + 1}>
            <div className={styles.itemHead}>
              <h3 className={styles.subheading}>{step.icon && <Icon name={step.icon} aria-hidden="true" />}{t(step.title.en, step.title.ar)}</h3>
              <button type="button" className={styles.linkButton} onClick={() => onEdit(index + 1)} aria-label={t(`Edit ${step.title.en}`, `تعديل ${step.title.ar}`)}><Icon name="pencil" aria-hidden="true" />{t("Edit", "تعديل")}</button>
            </div>
            {step.media?.(data)}
            {step.fields && <dl className={styles.dl}>{rows(step.fields(data.values), data.values, "")}{step.summary?.(data, locale === "ar" ? "ar" : "en").map((row) => <div key={row.label.en}><dt>{t(row.label.en, row.label.ar)}</dt><dd><bdi>{row.value}</bdi></dd></div>)}</dl>}
            {lists.map((list) => (data.lists[list.key] ?? []).map((item: Item, at) => (
              <div key={item.id}><h4>{t(list.itemName.en, list.itemName.ar)} {at + 1}</h4><dl className={styles.dl}>{rows(list.fields(item), item, `${list.key}.${item.id}.`)}</dl></div>
            )))}
          </section>
        );
      })}
    </>
  );
}

/* ---------- Wizard ---------- */
interface WizardProps {
  flow: FlowKey;
  steps: StepDef[];
  submitLabel: string;
  /** Null stops the submission, for example when something it depends on is missing. */
  onSubmit: (data: FlowData) => Application | null;
  /** Shown above the review of this flow's own steps. */
  reviewBefore?: ReactNode;
  /** A closing step shown in the progress list but reached only by submitting. */
  finalStep?: Bi;
}
/** Step position, validation, draft saving and submission, shared by both wizard designs. */
export function useWizard({ flow, steps, onSubmit }: Pick<WizardProps, "flow" | "steps" | "onSubmit">) {
  const { t } = useLocale();
  const data = usePartner()[flow];
  const [params, setParams] = useSearchParams();
  const total = steps.length;
  const current = Math.min(Math.max(1, Number(params.get("step")) || 1), data.reached, total);
  const step = steps[current - 1];
  const last = current === total;
  const [attempted, setAttempted] = useState<number | null>(null);
  const [draft, setDraft] = useState<"" | "saved" | "failed">("");
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(current);
  const sending = useRef(false);
  const errors: Errors = attempted === current ? stepErrors(step, data, t) : {};
  useEffect(() => {
    if (shown.current === current) return;
    shown.current = current;
    setDraft("");
    heading.current?.focus();
  }, [current]);
  const go = (next: number) => setParams(next === 1 ? {} : { step: String(next) });
  const fail = (number: number, found: Errors) => {
    setAttempted(number);
    if (number !== current) go(number);
    window.setTimeout(() => document.getElementById(domId(Object.keys(found)[0]))?.focus(), 60);
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const found = stepErrors(step, data, t);
    if (Object.keys(found).length) { fail(current, found); return; }
    if (!last) { setAttempted(null); partner.reach(flow, current + 1); go(current + 1); return; }
    // Submitting checks every step again, so an edit can't leave something missing behind it.
    for (let index = 0; index < total - 1; index += 1) {
      const missing = stepErrors(steps[index], data, t);
      if (Object.keys(missing).length) { fail(index + 1, missing); return; }
    }
    if (sending.current) return;
    sending.current = true;
    const application = onSubmit(data);
    if (!application) { sending.current = false; return; }
    partner.submit(flow, application);
    setParams({});
  };
  const saveDraft = () => {
    const values: Values = {};
    const lists: Record<string, Item[]> = {};
    const keep = (fields: FieldDef[], from: Values, into: Values) => fields.forEach((field) => {
      if (field.sensitive || field.private || field.type === "file" || !from[field.id]) return;
      into[field.id] = from[field.id];
      if (field.type === "phone" && from[`${field.id}Dial`]) into[`${field.id}Dial`] = from[`${field.id}Dial`];
    });
    for (const each of steps) {
      keep(each.fields?.(data.values) ?? [], data.values, values);
      for (const list of each.lists?.(data.values) ?? []) lists[list.key] = (data.lists[list.key] ?? []).map((item) => { const kept: Item = { id: item.id }; keep(list.fields(item), item, kept); return kept; }).filter((item) => Object.keys(item).length > 1);
    }
    setDraft(partner.saveDraft(flow, { values, lists }) ? "saved" : "failed");
  };
  return { data, total, current, step, last, errors, draft, heading, go, submit, saveDraft, binding: flowBinding(flow, data.values, data.files) };
}

export function Wizard({ flow, steps, submitLabel, onSubmit, reviewBefore, finalStep }: WizardProps) {
  const { t } = useLocale();
  const { data, total, current, step, last, errors, draft, heading, go, submit, saveDraft, binding } = useWizard({ flow, steps, onSubmit });
  const name = (index: number) => t(steps[index].title.en, steps[index].title.ar);
  return (
    <div className={styles.wizard}>
      <nav className={styles.stepper} aria-label={t("Registration progress", "خطوات التسجيل")}>
        <p className={styles.progress} data-progress>{t(`Step ${current} of ${total + (finalStep ? 1 : 0)}`, `الخطوة ${current} من ${total + (finalStep ? 1 : 0)}`)}</p>
        <ol>
          {steps.map((each, index) => {
            const number = index + 1;
            const state = number === current ? "current" : number < data.reached ? "done" : "upcoming";
            return (
              <li key={each.title.en} data-state={state}>
                <button type="button" disabled={number > data.reached} aria-current={number === current ? "step" : undefined} onClick={() => go(number)}>
                  <span className={styles.mark} aria-hidden="true">{state === "done" ? <Icon name="check" /> : number}</span><span className={styles.stepName}>{name(index)}</span>
                  {state === "done" && <span className={styles.srOnly}>{t("completed", "مكتملة")}</span>}
                </button>
              </li>
            );
          })}
          {finalStep && <li data-state="upcoming"><button type="button" disabled><span className={styles.mark} aria-hidden="true">{total + 1}</span><span className={styles.stepName}>{t(finalStep.en, finalStep.ar)}</span></button></li>}
        </ol>
      </nav>
      <form className={styles.form} onSubmit={submit} noValidate data-partner-form={flow} data-step={current}>
        <h2 ref={heading} tabIndex={-1} className={styles.stepTitle}>{name(current - 1)}</h2>
        {step.intro && <p className={styles.hint}>{t(step.intro.en, step.intro.ar)}</p>}
        {last && <>{reviewBefore}<ReviewSections steps={steps.slice(0, -1)} data={data} onEdit={go} /></>}
        {step.fields && <div className={styles.grid}>{step.fields(data.values).map((field) => <FieldView key={field.id} field={field} binding={binding} error={errors[field.id]} />)}</div>}
        {step.lists?.(data.values).map((list) => <ListEditor key={list.key} flow={flow} list={list} items={data.lists[list.key] ?? []} files={data.files} errors={errors} />)}
        {step.extra?.({ data, t, errors })}
        {Object.keys(errors).length > 0 && (
          <div className={styles.summary} role="alert" data-error-summary>
            <strong>{t("Please correct the following before continuing.", "يرجى تصحيح ما يلي قبل المتابعة.")}</strong>
            <ul>{[...new Set(Object.values(errors))].slice(0, 6).map((message) => <li key={message}>{message}</li>)}</ul>
          </div>
        )}
        <p role="status" className={styles.hint} data-draft-status>
          {draft === "saved" && t("Draft kept in this tab without personal details. Names, contact details, addresses, plate numbers, documents, photos, ID, licence and bank details are not saved: add them again after a reload.", "تم حفظ المسودة في هذا التبويب دون البيانات الشخصية. الأسماء ووسائل التواصل والعناوين وأرقام اللوحات والمستندات والصور وبيانات الهوية والرخصة والبنك لا تُحفظ: أضفها مرة أخرى بعد إعادة التحميل.")}
          {draft === "failed" && t("The draft couldn't be saved in this browser.", "تعذر حفظ المسودة في هذا المتصفح.")}
        </p>
        <div className={styles.actions}>
          <button type="button" className="button button--outline" onClick={saveDraft}>{t("Save as Draft", "حفظ كمسودة")}</button>
          <span className={styles.spacer} />
          {current > 1 ? <button type="button" className="button button--outline" onClick={() => go(current - 1)}>{t("Back", "رجوع")}</button>
            : <Link className="button button--outline" to="/transportation/add-your-car">{t("Back", "رجوع")}</Link>}
          <button type="submit" className="button button--primary">{last ? submitLabel : t("Next", "التالي")}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------- Confirmation ---------- */
export function Submitted({ application, title, children }: { application: Application | undefined; title: string; children: ReactNode }) {
  const { t, locale } = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <div className={styles.done} data-submitted>
      <span className={styles.doneMark}><Icon name="check" aria-hidden="true" /></span>
      <h2 ref={heading} tabIndex={-1}>{title}</h2>
      <p className={styles.note} role="note" data-simulated><Icon name="info" aria-hidden="true" /><span>{t("This is a simulated submission kept in this browser tab. Nothing was sent to Royal Vacation, and it has not been received or reviewed.", "هذا إرسال تجريبي محفوظ في تبويب المتصفح فقط. لم يُرسل أي شيء إلى رويال فاكيشن، ولم يتم استلامه أو مراجعته.")}</span></p>
      {application && (
        <dl className={styles.dl}>
          <div><dt>{t("Registration ID", "رقم التسجيل")}</dt><dd data-application-id><bdi dir="ltr">{application.id}</bdi></dd></div>
          <div><dt>{t("Submission date", "تاريخ الإرسال")}</dt><dd>{new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(application.submittedAt))}</dd></div>
        </dl>
      )}
      {children}
    </div>
  );
}
export const newApplicationId = () => `LOCAL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
