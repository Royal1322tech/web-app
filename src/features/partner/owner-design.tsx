import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { TransportHero } from "@/features/car-rental/transport-hero";
import { useLocale } from "@/features/localization/locale-provider";
import { FieldView, ListEditor } from "./fields";
import styles from "./owner.module.css";
import partnerStyles from "./partner.module.css";
import { bi, type Bi, type FlowData, type FlowKey, type Group, type StepDef } from "./types";
import { ReviewSections, useWizard } from "./wizard";

/** The two registration workflows share one frame; only these words, icons and pictures differ. */
export type RegistrationKind = "agency" | "owner";
interface KindDef { current: Bi; title: Bi; sideTitle: Bi; icon: IconName; side: { src: string; width: number; height: number; position: string } }
const kinds: Record<RegistrationKind, KindDef> = {
  agency: {
    current: bi("Travel Agency", "وكالة سفر"), title: bi("Travel Agency Registration", "تسجيل وكالة السفر"), sideTitle: bi("Travel Agency Registration", "تسجيل وكالة السفر"), icon: "building",
    side: { src: "/images/rental/partner/vclass.webp", width: 960, height: 720, position: "50% 55%" },
  },
  owner: {
    current: bi("Car Owner", "مالك سيارة"), title: bi("List Your Vehicle on Royal Vacation", "اعرض سيارتك على رويال فاكيشن"), sideTitle: bi("Car Owner Registration", "تسجيل مالك السيارة"), icon: "car",
    side: { src: "/images/rental/categories/suv.webp", width: 1200, height: 800, position: "50% 55%" },
  },
};
/** The one panoramic picture of the registration hero (2.4:1, the whole vehicle in frame). */
const HERO = { src: "/images/partner/agency-hero.webp", width: 1672, height: 697 };

/** The registration page frame: slim automotive hero with the step's line, then the white panel under it. */
export function OwnerShell({ heroText, kind = "owner", heroTitle, children }: { heroText: string; kind?: RegistrationKind; heroTitle?: string; children: ReactNode }) {
  const { t } = useLocale();
  const def = kinds[kind];
  const current = t(def.current.en, def.current.ar);
  return (
    <CatalogShell title={current} trail={[]} hideBreadcrumb bleed>
      {/* The partner `page` class carries the shared form styles. */}
      <div className={`${partnerStyles.page} ${styles.design}`} data-owner-design data-registration={kind}>
        <TransportHero variant="banner" ratio={HERO.width / HERO.height} accentLine data-partner-hero trail={[{ to: "/transportation", label: t("Transportation", "خدمات النقل") }]} current={current}
          eyebrow={<Link to="/transportation/add-your-car">{t("Add Your Car", "أضف سيارتك")}</Link>}
          title={heroTitle ?? t(def.title.en, def.title.ar)} text={heroText}
          media={<ResponsiveImage src={HERO.src} alt="" width={HERO.width} height={HERO.height} sizes="(max-width: 1099px) 100vw, 650px" fullFrame eager />} />
        <div className={styles.panel}>{children}</div>
      </div>
    </CatalogShell>
  );
}

interface ProgressProps { title: string; kind: RegistrationKind; names: Bi[]; current: number; reached: number; onGo?: (step: number) => void }
function Progress({ title, kind, names, current, reached, onGo }: ProgressProps) {
  const { t } = useLocale();
  const def = kinds[kind];
  return (
    <nav className={styles.progress} aria-label={title} data-registration-sidebar>
      <div className={styles.typeHead}>
        <span className={styles.typeIcon}><Icon name={def.icon} aria-hidden="true" /></span>
        <strong>{t(def.sideTitle.en, def.sideTitle.ar)}</strong>
      </div>
      <div className={styles.progressHead}><span data-progress>{t(`${current} of ${names.length}`, `${current} من ${names.length}`)}</span></div>
      <span className={styles.bar} aria-hidden="true"><span style={{ width: `${(current / names.length) * 100}%` }} /></span>
      <ol>
        {names.map((name, index) => {
          const number = index + 1;
          const state = number === current ? "current" : number < reached ? "done" : "upcoming";
          return (
            <li key={name.en} data-state={state}>
              <button type="button" disabled={!onGo || number > reached} aria-current={number === current ? "step" : undefined} onClick={() => onGo?.(number)}>
                <span className={styles.dot} aria-hidden="true">{state === "done" ? <Icon name="check" /> : number}</span>
                <span className={styles.stepName}>{t(name.en, name.ar)}</span>
                {state === "done" && <span className={styles.srOnly}>{t("completed", "مكتملة")}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <div className={styles.sideImage} aria-hidden="true"><ResponsiveImage src={def.side.src} alt="" width={def.side.width} height={def.side.height} sizes="272px" style={{ objectPosition: def.side.position }} /></div>
    </nav>
  );
}

interface OwnerWizardProps {
  flow: FlowKey;
  kind?: RegistrationKind;
  steps: StepDef[];
  progressTitle: string;
  submitLabel: string;
  onSubmit: Parameters<typeof useWizard>[0]["onSubmit"];
  /** Listed in the progress but reached only by submitting. */
  finalStep?: Bi;
  /** Shown after the review of this flow's own steps. */
  reviewAfter?: ReactNode;
}
export function OwnerWizard({ flow, kind = "owner", steps, progressTitle, submitLabel, onSubmit, finalStep, reviewAfter }: OwnerWizardProps) {
  const { t } = useLocale();
  const { data, current, step, last, errors, draft, heading, go, submit, saveDraft, binding } = useWizard({ flow, steps, onSubmit });
  const names = [...steps.map((each) => each.short ?? each.title), ...(finalStep ? [finalStep] : [])];
  const description = step.description ?? step.intro;
  const next = names[current];
  return (
    <OwnerShell kind={kind} heroText={step.heroText ? t(step.heroText.en, step.heroText.ar) : kind === "agency" ? t("Register as a travel agency and become a tourism transport partner with Royal Vacation.", "سجّل كوكالة سفر وكن شريك نقل سياحي مع رويال فاكيشن.") : t("Tell us about you and your drivers, then add your car.", "عرّفنا بنفسك وبسائقيك، ثم أضف سيارتك.")}>
      <Progress title={progressTitle} kind={kind} names={names} current={current} reached={data.reached} onGo={go} />
      <form className={styles.form} onSubmit={submit} noValidate data-partner-form={flow} data-step={current}>
        <div className={styles.layout} data-aside={step.aside ? true : undefined}>
          <section className={styles.card}>
            <header key={`head-${current}`} className={styles.head}>
              {step.icon && <span className={styles.headIcon}><Icon name={step.icon} aria-hidden="true" /></span>}
              <div>
                <h2 ref={heading} tabIndex={-1}>{t(step.title.en, step.title.ar)}</h2>
                {description && <p>{t(description.en, description.ar)}</p>}
              </div>
            </header>
            {last && (
              <div className={styles.review}>
                <ReviewSections steps={steps.slice(0, -1)} data={data} onEdit={go} />
                {reviewAfter}
              </div>
            )}
            <Groups key={`groups-${current}`} flow={flow} step={step} data={data} binding={binding} errors={errors} />
            {Object.keys(errors).length > 0 && (
              <div className={partnerStyles.summary} role="alert" data-error-summary>
                <strong>{t("Please correct the following before continuing.", "يرجى تصحيح ما يلي قبل المتابعة.")}</strong>
                <ul>{[...new Set(Object.values(errors))].slice(0, 6).map((message) => <li key={message}>{message}</li>)}</ul>
              </div>
            )}
          </section>
          {step.aside && <aside className={styles.aside}>{step.aside({ data, t })}</aside>}
        </div>
        <p role="status" className={styles.draft} data-draft-status>
          {draft === "saved" && t("Draft kept in this tab without personal details. Names, contact details, addresses, plate numbers, documents, photos, ID, licence and bank details are not saved: add them again after a reload.", "تم حفظ المسودة في هذا التبويب دون البيانات الشخصية. الأسماء ووسائل التواصل والعناوين وأرقام اللوحات والمستندات والصور وبيانات الهوية والرخصة والبنك لا تُحفظ: أضفها مرة أخرى بعد إعادة التحميل.")}
          {draft === "failed" && t("The draft couldn't be saved in this browser.", "تعذر حفظ المسودة في هذا المتصفح.")}
        </p>
        <div className={styles.footer}>
          <button type="button" className={styles.secondary} onClick={saveDraft}><Icon name="document" aria-hidden="true" />{t("Save as Draft", "حفظ كمسودة")}</button>
          <span className={styles.spacer} />
          {current > 1 ? <button type="button" className={styles.secondary} onClick={() => go(current - 1)}><Icon name="arrowRight" aria-hidden="true" className={styles.backArrow} />{t("Back", "رجوع")}</button>
            : <Link className={styles.secondary} to="/transportation/add-your-car"><Icon name="arrowRight" aria-hidden="true" className={styles.backArrow} />{t("Back", "رجوع")}</Link>}
          <button type="submit" className={styles.primary}>
            {last ? submitLabel : t(`Next: ${next.en}`, `التالي: ${next.ar}`)}
            <Icon name={last ? "send" : "arrowRight"} aria-hidden="true" data-directional />
          </button>
        </div>
      </form>
    </OwnerShell>
  );
}

/** The step's cards. Anything a step does not place in a card still shows, in a card of its own. */
function Groups({ flow, step, data, binding, errors }: { flow: FlowKey; step: StepDef; data: FlowData; binding: ReturnType<typeof useWizard>["binding"]; errors: Record<string, string> }) {
  const { t } = useLocale();
  const fields = step.fields?.(data.values) ?? [];
  const lists = step.lists?.(data.values) ?? [];
  const groups = step.groups ?? [];
  const placed = new Set(groups.flatMap((group) => group.items));
  const rest = [...fields.map((field) => field.id), ...lists.map((list) => `list:${list.key}`), ...(step.extra ? ["extra"] : [])].filter((item) => !placed.has(item));
  const render = (item: string) => {
    if (item === "extra") return step.extra ? <div key={item} className={styles.extra}>{step.extra({ data, t, errors })}</div> : null;
    if (item.startsWith("list:")) {
      const list = lists.find((each) => `list:${each.key}` === item);
      return list ? <ListEditor key={item} flow={flow} list={list} items={data.lists[list.key] ?? []} files={data.files} errors={errors} /> : null;
    }
    const field = fields.find((each) => each.id === item);
    return field ? <FieldView key={field.id} field={field} binding={binding} error={errors[field.id]} /> : null;
  };
  const all: Group[] = rest.length ? [...groups, { key: "main", items: rest }] : groups;
  return (
    <div className={styles.groups}>
      {all.map((group) => (
        <div key={group.key} className={styles.group} data-group={group.key}>
          {group.title && (
            <div className={styles.groupHead}>
              <h3>{group.icon && <Icon name={group.icon} aria-hidden="true" />}{t(group.title.en, group.title.ar)}</h3>
              {group.note && <p><Icon name="info" aria-hidden="true" />{t(group.note.en, group.note.ar)}</p>}
            </div>
          )}
          <div className={styles.fields}>{group.items.map(render)}</div>
        </div>
      ))}
    </div>
  );
}

/** The closing screen: everything in the progress list is done. */
export function OwnerConfirmation({ progressTitle, kind = "owner", names, title, text, children }: { progressTitle: string; kind?: RegistrationKind; names: Bi[]; title: string; text: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <>
      <Progress title={progressTitle} kind={kind} names={names} current={names.length} reached={names.length} />
      <section className={`${styles.card} ${styles.confirm}`} data-submitted>
        <span className={styles.success}><Icon name="check" aria-hidden="true" /></span>
        <h2 ref={heading} tabIndex={-1}>{title}</h2>
        <p className={styles.lead}>{text}</p>
        {children}
      </section>
    </>
  );
}
