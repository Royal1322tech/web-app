import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { useLocale } from "@/features/localization/locale-provider";
import type { Bi } from "../types";
import partnerStyles from "../partner.module.css";
import styles from "./onboarding.module.css";

/** The supplied originals (2172 x 724, no text in the pictures): the navy sky on the left carries the words. */
export const heroImages = {
  owner: { src: "/images/transportation/registration/hero-car-owner.webp", width: 2172, height: 724 },
  agency: { src: "/images/transportation/registration/hero-agency-partner.webp", width: 2172, height: 724 },
} as const;

/** The panoramic banner: the words on the navy sky at the start side, the people and vehicles on the other, a curved lower edge with a gold accent. */
export function Hero({ variant, eyebrow, title, text, children }: { variant: "owner" | "agency"; eyebrow: string; title: string; text: string; children?: ReactNode }) {
  const image = variant === "agency" ? heroImages.agency : heroImages.owner;
  return (
    <section className={styles.hero} data-variant={variant} data-partner-hero>
      <div className={styles.heroPicture}>
        {/* Phones and tablets show the right part (the people and the vehicles) at its own ratio; wide screens show it all. */}
        <ResponsiveImage src={image.src} width={image.width} height={image.height} alt="" sizes="(max-width: 599px) 225vw, (max-width: 999px) 150vw, 100vw" eager fullFrame />
      </div>
      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1>{title}</h1>
        <p className={styles.heroText}>{text}</p>
        {children}
      </div>
      <svg className={styles.wave} viewBox="0 0 1440 96" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path className={styles.waveGold} d="M0 40 C 90 62 220 84 430 90 C 230 78 100 60 0 52 Z" />
        <path className={styles.waveFill} d="M0 56 C 220 92 460 96 720 66 C 980 36 1200 24 1440 52 V96 H0 Z" />
      </svg>
    </section>
  );
}

export interface StepMeta { title: Bi; description?: Bi; icon: IconName }

/** The connected horizontal stepper: completed steps carry a check, the current step the brand accent, later steps stay neutral. */
export function Stepper({ steps, current, reached, onGo }: { steps: StepMeta[]; current: number; reached: number; onGo: (step: number) => void }) {
  const { t } = useLocale();
  return (
    <nav className={styles.stepper} aria-label={t("Registration steps", "خطوات التسجيل")}>
      <p className={styles.stepCount} data-progress>{t(`Step ${current} of ${steps.length}: ${steps[current - 1].title.en}`, `الخطوة ${current} من ${steps.length}: ${steps[current - 1].title.ar}`)}</p>
      <ol style={{ "--count": steps.length } as React.CSSProperties}>
        {steps.map((step, index) => {
          const number = index + 1;
          const state = number === current ? "current" : number < reached || (number < current) ? "done" : "upcoming";
          return (
            <li key={step.title.en} data-state={state}>
              <button type="button" disabled={number > reached} aria-current={number === current ? "step" : undefined} onClick={() => onGo(number)}>
                <span className={styles.stepMark} aria-hidden="true">{state === "done" ? <Icon name="check" /> : number}</span>
                <span className={styles.stepLabel}>{t(step.title.en, step.title.ar)}</span>
                {state === "done" && <span className={styles.srOnly}>{t("completed", "مكتمل")}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The vertical Registration Progress list. */
export function ProgressList({ steps, current, reached, onGo, withDescription }: { steps: StepMeta[]; current: number; reached: number; onGo: (step: number) => void; withDescription?: boolean }) {
  const { t } = useLocale();
  return (
    <section className={styles.progressCard} aria-labelledby="ob-progress-title">
      <h2 id="ob-progress-title">{t("Registration Progress", "تقدم التسجيل")}</h2>
      <ol>
        {steps.map((step, index) => {
          const number = index + 1;
          const state = number === current ? "current" : number < reached || number < current ? "done" : "upcoming";
          const status = state === "done" ? t("Completed", "مكتمل") : state === "current" ? t("In Progress", "قيد التنفيذ") : t("Pending", "قيد الانتظار");
          return (
            <li key={step.title.en} data-state={state}>
              <button type="button" disabled={number > reached} onClick={() => onGo(number)} aria-current={number === current ? "step" : undefined}>
                <span className={styles.stepMark} aria-hidden="true">{state === "done" ? <Icon name="check" /> : number}</span>
                <span className={styles.progressText}><strong>{t(step.title.en, step.title.ar)}</strong><small>{withDescription && step.description ? t(step.description.en, step.description.ar) : status}</small></span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function IntroCard({ icon, title, text, image }: { icon: IconName; title: string; text: string; image?: { src: string; width: number; height: number; position?: string } }) {
  return (
    <section className={styles.introCard}>
      <div className={styles.introHead}><span className={styles.badgeIcon}><Icon name={icon} aria-hidden="true" /></span><div><h2>{title}</h2><p>{text}</p></div></div>
      {image && <div className={styles.introPicture}><ResponsiveImage src={image.src} width={image.width} height={image.height} alt="" sizes="(max-width: 1023px) 92vw, 320px" fullFrame style={image.position ? { objectPosition: image.position } : undefined} /><svg viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true"><path className={styles.waveGold} d="M0 34 C 80 8 190 4 300 12 V40 H0Z" /><path className={styles.introWave} d="M0 40 C 90 16 200 14 300 22 V40 H0Z" /></svg></div>}
    </section>
  );
}

/** Step card heading: icon badge, title and a one-line description. */
export function StepHead({ icon, title, text, children, headingRef }: { icon: IconName; title: string; text?: string; children?: ReactNode; headingRef?: React.Ref<HTMLHeadingElement> }) {
  return (
    <header className={styles.stepHead}>
      <span className={styles.badgeIcon}><Icon name={icon} aria-hidden="true" /></span>
      <div><h2 ref={headingRef} tabIndex={-1}>{title}</h2>{text && <p>{text}</p>}</div>
      {children}
    </header>
  );
}

export function Shell({ variant, hero, children }: { variant: "owner" | "agency" | "plain"; hero: ReactNode; children: ReactNode }) {
  const { t } = useLocale();
  return (
    <CatalogShell title={t("Add Your Car", "أضف سيارتك")} trail={[{ to: "/transportation", label: t("Transportation", "خدمات النقل") }]} hideBreadcrumb bleed>
      <div className={`${styles.page} ${partnerStyles.page}`} data-variant={variant}>
        {hero}
        <div className={styles.container}>{children}</div>
      </div>
    </CatalogShell>
  );
}

/** Back and Next, in reading order; arrows follow the writing direction. */
export function StepActions({ onBack, backTo, next, nextLabel, busy, secondary, nextIcon = "arrowRight" }: { onBack?: () => void; backTo?: string; next?: () => void; nextLabel: string; busy?: boolean; secondary?: ReactNode; nextIcon?: IconName }) {
  const { t } = useLocale();
  return (
    <div className={styles.actions}>
      {secondary}
      <span className={styles.spacer} />
      {onBack ? <button type="button" className={styles.backButton} onClick={onBack}><Icon name="back" data-directional aria-hidden="true" />{t("Back", "رجوع")}</button>
        : <Link className={styles.backButton} to={backTo ?? "/transportation/add-your-car"}><Icon name="back" data-directional aria-hidden="true" />{t("Back", "رجوع")}</Link>}
      <button type={next ? "button" : "submit"} className={styles.nextButton} onClick={next} disabled={busy} data-next>{nextLabel}<Icon name={nextIcon} data-directional aria-hidden="true" /></button>
    </div>
  );
}

/** Right-hand drawer (left in Arabic) that keeps the page visible behind it. A full screen sheet on phones. */
export function Drawer({ title, icon, open, dirty, onClose, children, footer }: { title: string; icon: IconName; open: boolean; dirty: boolean; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  const { t } = useLocale();
  const panel = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState(false);
  const state = useRef({ dirty, onClose });
  useEffect(() => { state.current = { dirty, onClose }; });
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => panel.current?.querySelector<HTMLElement>("input:not([type=file]), select, textarea, button")?.focus(), 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); if (state.current.dirty) setConfirming(true); else state.current.onClose(); return; }
      if (event.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]):not([type=file]), select:not([disabled]), textarea:not([disabled])")];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => { window.clearTimeout(timer); document.removeEventListener("keydown", onKey, true); document.body.style.overflow = previous; opener?.focus?.(); };
  }, [open]);
  if (!open) return null;
  const request = () => { if (dirty) setConfirming(true); else onClose(); };
  const discard = () => { setConfirming(false); onClose(); };
  return createPortal(
    <div className={`${styles.drawerLayer} ${partnerStyles.page}`} data-drawer>
      <div className={styles.backdrop} onClick={request} aria-hidden="true" />
      <div ref={panel} className={styles.drawer} role="dialog" aria-modal="true" aria-labelledby="ob-drawer-title">
        <header className={styles.drawerHead}>
          <span className={styles.badgeIcon}><Icon name={icon} aria-hidden="true" /></span>
          <h2 id="ob-drawer-title">{title}</h2>
          <button type="button" className={styles.closeButton} onClick={request} aria-label={t("Close", "إغلاق")}><Icon name="close" aria-hidden="true" /></button>
        </header>
        <div className={styles.drawerBody}>{children}</div>
        {confirming && (
          <div className={styles.discard} role="alertdialog" aria-label={t("Unsaved changes", "تغييرات غير محفوظة")}>
            <p>{t("Discard your unsaved changes?", "هل تريد تجاهل التغييرات غير المحفوظة؟")}</p>
            <button type="button" className={styles.backButton} onClick={() => setConfirming(false)}>{t("Keep editing", "متابعة التعديل")}</button>
            <button type="button" className={styles.dangerButton} onClick={discard}>{t("Discard", "تجاهل")}</button>
          </div>
        )}
        <footer className={styles.drawerFoot}>{footer}</footer>
      </div>
    </div>,
    document.body,
  );
}
