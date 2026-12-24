import { type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { availability, useOptions } from "@/features/transportation-api/options-store";
import { FieldView, ListEditor } from "./fields";
import { Hero, IntroCard, ProgressList, Shell, StepActions, StepHead, Stepper, type StepMeta } from "./onboarding/layout";
import { AvailabilityNotice, StopNotice } from "./onboarding/notices";
import styles from "./onboarding/onboarding.module.css";
import { type FlowData, type FlowKey, type Group, type StepDef } from "./types";
import { useWizard, type WizardProps } from "./wizard";

/** The two registration workflows share one frame; only these words, icons and pictures differ. */
export type RegistrationKind = "agency" | "owner";
/** High-resolution photographs, cropped from the supplied originals: one per step topic, no text or interface inside. */
const side = (name: string, width: number, height: number, position?: string) => ({ src: `/images/transportation/registration/side-${name}.webp`, width, height, position });
const ownerImages = [side("owner", 1603, 981, "62% 38%"), side("vehicle", 1280, 853), side("driver", 820, 424)];
const agencyImages = [side("agency", 1536, 1024, "50% 62%"), side("agency", 1536, 1024, "50% 62%"), side("fleet", 1260, 474), side("fleet", 1260, 474)];
const whyJoin: [IconName, string, string][] = [["calendar", "Get Booking Requests", "احصل على طلبات الحجز"], ["shield", "Verified & Trusted Platform", "منصة موثوقة ومعتمدة"], ["coins", "Earn Extra Income", "اكسب دخلًا إضافيًا"], ["headset", "Dedicated Support", "دعم مخصص"]];

/** The registration page frame (compact hero) shared by the form, the result and the tracking pages. */
export function OwnerShell({ kind = "owner", children }: { kind?: RegistrationKind; children: ReactNode }) {
  const { t } = useLocale();
  const hero = kind === "agency"
    ? <Hero variant="agency" eyebrow={t("Transportation Partner", "شريك النقل")} title={t("Become an Agency Partner", "انضم إلينا كشريك نقل")}
      text={t("Register your company, manage your fleet and drivers, and grow your transportation business with Royal Vacation.", "سجّل شركتك وأدر أسطول سياراتك وسائقيك ووسّع نطاق أعمالك مع رويال فاكيشن.")} />
    : <Hero variant="owner" eyebrow={t("Transportation Partner", "شريك النقل")} title={t("Become a Car Owner Partner", "انضم إلينا كمالك سيارة")}
      text={t("List your vehicle with Royal Vacation and receive transportation booking requests.", "أضف سيارتك إلى رويال فاكيشن واستقبل طلبات حجز خدمات النقل.")} />;
  return <Shell variant={kind} hero={hero}>{children}</Shell>;
}

interface OwnerWizardProps {
  flow: FlowKey;
  kind: RegistrationKind;
  steps: StepDef[];
  submitLabel: string;
  /** The finished registration screen. */
  submitted: ReactNode;
}
export function OwnerWizard({ flow, kind, steps, submitLabel, submitted, advance, finish, saveToServer }: OwnerWizardProps & Pick<WizardProps, "advance" | "finish" | "saveToServer">) {
  const { t } = useLocale();
  const { data, current, step, last, errors, draft, busy, stop, wait, heading, go, submit, saveDraft, binding } = useWizard({ flow, steps, advance, finish, saveToServer });
  const partnerType = flow === "owner" ? "individual" : "company";
  const country = data.values.country ?? "";
  const options = useOptions(partnerType, country);
  const open = availability(partnerType, country);
  const metas: StepMeta[] = steps.map((each) => ({ title: each.short ?? each.title, description: each.blurb, icon: each.icon ?? "document" }));
  if (data.submittedId) return <OwnerShell kind={kind}>{submitted}</OwnerShell>;
  const description = step.description ?? step.intro;
  const next = metas[current];
  const stepper = <Stepper steps={metas} current={current} reached={data.reached} onGo={go} />;
  const card = (
    <form className={styles.card} onSubmit={submit} noValidate data-partner-form={flow} data-step={current}>
      <StepHead key={`head-${current}`} icon={metas[current - 1].icon} title={t(step.title.en, step.title.ar)} text={description ? t(description.en, description.ar) : undefined} headingRef={heading} />
      <AvailabilityNotice state={open} onRetry={options.retry} />
      {step.body ? step.body({ data, t, errors, go, binding }) : <Groups key={`groups-${current}`} flow={flow} step={step} data={data} binding={binding} errors={errors} />}
      {Object.keys(errors).length > 0 && (
        <div className={styles.summary} role="alert" data-error-summary>
          <strong>{t("Please correct the following before continuing.", "يرجى تصحيح ما يلي قبل المتابعة.")}</strong>
          <ul>{[...new Set(Object.values(errors))].slice(0, 6).map((message) => <li key={message}>{message}</li>)}</ul>
        </div>
      )}
      {stop && <StopNotice issue={stop} flow={flow} />}
      <p role="status" className={styles.draftNote} data-draft-status>
        {draft?.kind === "saved" && t(`Draft saved${draft.number ? ` as application ${draft.number}` : ""}. It has not been submitted yet. Keep this page open to finish it: if you close or reload the page, you will need to start a new application.`, `تم حفظ المسودة${draft.number ? ` كطلب رقم ${draft.number}` : ""}. لم يتم إرسالها بعد. أبقِ هذه الصفحة مفتوحة لإكمالها: إذا أغلقت الصفحة أو أعدت تحميلها فستحتاج إلى بدء طلب جديد.`)}
        {draft?.kind === "failed" && t("The draft was not saved.", "لم يتم حفظ المسودة.")}
      </p>
      <StepActions onBack={current > 1 ? () => go(current - 1) : undefined} busy={busy !== null || wait > 0}
        nextLabel={busy === "next" ? (last ? t("Submitting…", "جارٍ الإرسال…") : t("Saving…", "جارٍ الحفظ…")) : last ? submitLabel : t(`Next: ${next.title.en}`, `التالي: ${next.title.ar}`)} nextIcon={last ? "send" : "arrowRight"}
        secondary={<button type="button" className={styles.backButton} onClick={saveDraft} disabled={busy !== null || wait > 0} data-save-draft><Icon name="document" aria-hidden="true" />{busy === "draft" ? t("Saving…", "جارٍ الحفظ…") : t("Save as Draft", "حفظ كمسودة")}</button>} />
    </form>
  );
  if (kind === "agency") {
    return (
      <OwnerShell kind="agency">
        <div className={styles.layout} data-kind="agency">
          <aside className={styles.aside}>
            <IntroCard icon="building" title={t("Agency / Company", "وكالة / شركة")} text={t("Register your company, and your vehicles and drivers, and start receiving bookings.", "سجّل شركتك وسياراتك وسائقيك وابدأ في تلقي الحجوزات.")} image={current <= 4 ? agencyImages[current - 1] : undefined} />
            <ProgressList steps={metas} current={current} reached={data.reached} onGo={go} withDescription />
          </aside>
          <div className={styles.main}>
            <h2 className={styles.mainTitle}><span className={styles.badgeIcon}><Icon name="building" aria-hidden="true" /></span>{t("Add Your Car – Agency / Company Registration", "أضف سيارتك – تسجيل وكالة / شركة")}</h2>
            {stepper}
            {card}
          </div>
        </div>
      </OwnerShell>
    );
  }
  return (
    <OwnerShell kind="owner">
      {stepper}
      <div className={styles.layout} data-kind="owner">
        <aside className={styles.aside}>
          <IntroCard icon="userOutline" title={t("Individual Owner", "مالك فرد")} text={t("Register your personal vehicle and start receiving booking requests.", "سجّل سيارتك الشخصية وابدأ في تلقي طلبات الحجز.")} image={ownerImages[Math.min(current, 3) - 1]} />
          {current === 1 ? (
            <section className={styles.whyCard} aria-labelledby="ob-why"><h2 id="ob-why">{t("Why Join Us?", "لماذا تنضم إلينا؟")}</h2>
              <ul>{whyJoin.map(([icon, en, ar]) => <li key={en}><Icon name={icon} aria-hidden="true" />{t(en, ar)}</li>)}</ul></section>
          ) : <ProgressList steps={metas} current={current} reached={data.reached} onGo={go} />}
        </aside>
        {card}
      </div>
    </OwnerShell>
  );
}

/** The step's cards. Anything a step does not place in a card still shows, in a card of its own. */
export function Groups({ flow, step, data, binding, errors }: { flow: FlowKey; step: StepDef; data: FlowData; binding: ReturnType<typeof useWizard>["binding"]; errors: Record<string, string> }) {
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
      {all.map((group) => {
        const shown = group.items.map(render).filter(Boolean);
        // A card whose answers are all kept for a later API version is not drawn.
        if (!shown.length) return null;
        return (
          <section key={group.key} className={styles.section} data-group={group.key}>
            {group.title && <h3>{group.icon && <Icon name={group.icon} aria-hidden="true" />}{t(group.title.en, group.title.ar)}</h3>}
            {group.note && <p className={styles.sectionNote}>{t(group.note.en, group.note.ar)}</p>}
            <div className={group.key === "images" ? styles.photoGrid : styles.fields}>{shown}</div>
          </section>
        );
      })}
    </div>
  );
}
