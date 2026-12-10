import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { styles as base } from "../ui";
import { DOCUMENT_TYPES, fileProblem, MAX_PHOTOS, PHOTO_TYPES, type Option } from "./model";
import styles from "./list-car.module.css";

const Required = () => <span className={styles.required} aria-hidden="true"> *</span>;
const ErrorText = ({ id, error }: { id: string; error?: string }) => (error ? <span id={`${id}-error`} className={base.fieldError} role="alert">{error}</span> : null);
const describe = (id: string, error?: string) => ({ "aria-invalid": !!error, "aria-describedby": error ? `${id}-error` : undefined });

type FieldProps = { id: string; label: string; error?: string; required?: boolean; wide?: boolean; third?: boolean };
const cell = ({ wide, third }: Pick<FieldProps, "wide" | "third">) => `${base.field}${wide ? ` ${base.full}` : third ? ` ${base.third}` : ""}`;

export function TextField({ id, label, error, required = true, wide, third, value, onValue, ...input }: FieldProps & { value: string; onValue: (value: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "id">) {
  return (
    <div className={cell({ wide, third })}>
      <label htmlFor={id}><span>{label}{required && <Required />}</span></label>
      <input id={id} className="input" required={required} value={value} onChange={(event) => onValue(event.target.value)} {...describe(id, error)} {...input} />
      <ErrorText id={id} error={error} />
    </div>
  );
}

export function SelectField({ id, label, error, required = true, wide, third, value, onValue, placeholder, options, disabled }: FieldProps & { value: string; onValue: (value: string) => void; placeholder?: string; options: { value: string; label: string }[]; disabled?: boolean }) {
  return (
    <div className={cell({ wide, third })}>
      <label htmlFor={id}><span>{label}{required && <Required />}</span></label>
      <select id={id} className="input" required={required} disabled={disabled} value={value} onChange={(event) => onValue(event.target.value)} {...describe(id, error)}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ErrorText id={id} error={error} />
    </div>
  );
}

export function PhoneField({ id, label, error, dial, phone, dialCodes, onDial, onPhone, disabled }: { id: string; label: string; error?: string; dial: string; phone: string; dialCodes: readonly string[]; onDial: (value: string) => void; onPhone: (value: string) => void; disabled?: boolean }) {
  const { t } = useLocale();
  return (
    <div className={base.field}>
      <label htmlFor={id}><span>{label}<Required /></span></label>
      <div className={styles.phone}>
        <select className="input" dir="ltr" aria-label={t("Country code", "رمز الدولة")} value={dial} disabled={disabled} onChange={(event) => onDial(event.target.value)}>
          {dialCodes.map((code) => <option key={code} value={code}>{code}</option>)}
        </select>
        <input id={id} className="input" type="tel" inputMode="tel" dir="ltr" autoComplete="tel-national" required disabled={disabled} value={phone} onChange={(event) => onPhone(event.target.value)} {...describe(id, error)} />
      </div>
      <ErrorText id={id} error={error} />
    </div>
  );
}

export function CheckChips({ id, label, options, selected, onChange, error, required }: { id: string; label: string; options: Option[]; selected: string[]; onChange: (next: string[]) => void; error?: string; required?: boolean }) {
  const { locale } = useLocale();
  return (
    <fieldset className={styles.group} aria-describedby={error ? `${id}-error` : undefined}>
      <legend>{label}{required && <Required />}</legend>
      <div className={styles.chips}>
        {options.map((option) => (
          <label key={option.id} className={styles.chip}>
            <input type="checkbox" checked={selected.includes(option.id)} aria-invalid={!!error} onChange={(event) => onChange(event.target.checked ? [...selected, option.id] : selected.filter((item) => item !== option.id))} />
            <span>{locale === "ar" ? option.ar : option.en}</span>
          </label>
        ))}
      </div>
      <ErrorText id={id} error={error} />
    </fieldset>
  );
}

export function ChoiceCards({ name, label, value, onChange, choices }: { name: string; label: string; value: string; onChange: (value: string) => void; choices: { value: string; icon: IconName; title: string; text: string }[] }) {
  return (
    <fieldset className={styles.group}>
      <legend>{label}<Required /></legend>
      <div className={styles.choices}>
        {choices.map((choice) => (
          <label key={choice.value} className={styles.choice}>
            <input type="radio" name={name} value={choice.value} checked={value === choice.value} onChange={() => onChange(choice.value)} />
            <Icon name={choice.icon} aria-hidden="true" />
            <span><strong>{choice.title}</strong><small>{choice.text}</small></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One document: the file stays in memory on this page. */
export function UploadCard({ id, label, hint, file, onFile, error, required, icon = "document" }: { id: string; label: string; hint: string; file: File | null; onFile: (file: File | null) => void; error?: string; required?: boolean; icon?: IconName }) {
  const { t } = useLocale();
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const message = problem ?? error;
  return (
    <div className={styles.upload} data-upload={id} data-filled={!!file}>
      <div className={styles.uploadHead}><Icon name={file ? "check" : icon} aria-hidden="true" /><div><strong id={`${id}-label`}>{label}{required && <Required />}</strong><small id={`${id}-hint`}>{hint}</small></div></div>
      <label className={styles.drop}>
        <input ref={input} id={id} type="file" accept={DOCUMENT_TYPES.join(",")} aria-labelledby={`${id}-label`} aria-invalid={!!message} aria-describedby={message ? `${id}-error` : `${id}-hint`}
          onChange={(event) => {
            const next = event.target.files?.[0];
            event.target.value = "";
            if (!next) return;
            const found = fileProblem(next, DOCUMENT_TYPES, t);
            setProblem(found);
            if (!found) onFile(next);
          }} />
        <Icon name="upload" aria-hidden="true" />
        <span>{file ? t("Replace file", "استبدال الملف") : t("Upload file", "رفع ملف")}</span>
      </label>
      {file && (
        <div className={styles.fileName}>
          <bdi>{file.name}</bdi>
          <button type="button" className={base.iconButton} aria-label={t(`Remove ${label}`, `إزالة ${label}`)} onClick={() => { setProblem(null); onFile(null); input.current?.focus(); }}><Icon name="trash" aria-hidden="true" /></button>
        </div>
      )}
      <ErrorText id={id} error={message} />
    </div>
  );
}

function Photo({ file, index, onRemove }: { file: File; index: number; onRemove: () => void }) {
  const { t } = useLocale();
  const image = useRef<HTMLImageElement>(null);
  // The preview URL lives only as long as the thumbnail does.
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <li className={styles.photo}>
      <img ref={image} alt={t(`Vehicle photo ${index + 1}`, `صورة السيارة ${index + 1}`)} />
      <button type="button" aria-label={t(`Remove photo ${index + 1}`, `إزالة الصورة ${index + 1}`)} onClick={onRemove}><Icon name="close" aria-hidden="true" /></button>
    </li>
  );
}

export function PhotoPicker({ photos, onChange, error }: { photos: File[]; onChange: (photos: File[]) => void; error?: string }) {
  const { t } = useLocale();
  const [problem, setProblem] = useState<ReactNode>(null);
  const message = problem ?? error;
  return (
    <fieldset className={styles.group} aria-describedby="car-photos-help">
      <legend>{t("Vehicle photos", "صور السيارة")}<Required /></legend>
      <p id="car-photos-help" className={styles.help}>{t(`Up to ${MAX_PHOTOS} photos (JPG, PNG or WebP, 5 MB each).`, `حتى ${MAX_PHOTOS} صور (JPG أو PNG أو WebP، حتى 5 ميجابايت لكل صورة).`)}</p>
      <ul className={styles.photos}>
        {photos.map((file, index) => <Photo key={`${file.name}-${file.size}-${file.lastModified}-${index}`} file={file} index={index} onRemove={() => onChange(photos.filter((_, at) => at !== index))} />)}
        {photos.length < MAX_PHOTOS && (
          <li>
            <label className={styles.addPhoto}>
              <input id="car-photos" type="file" multiple accept={PHOTO_TYPES.join(",")} aria-invalid={!!message} aria-describedby={message ? "car-photos-error" : "car-photos-help"}
                onChange={(event) => {
                  const chosen = [...(event.target.files ?? [])];
                  event.target.value = "";
                  const good = chosen.filter((file) => !fileProblem(file, PHOTO_TYPES, t));
                  const bad = chosen.find((file) => fileProblem(file, PHOTO_TYPES, t));
                  const room = MAX_PHOTOS - photos.length;
                  setProblem(bad ? fileProblem(bad, PHOTO_TYPES, t) : good.length > room ? t(`Only ${MAX_PHOTOS} photos can be added.`, `يمكن إضافة ${MAX_PHOTOS} صور فقط.`) : null);
                  if (good.length) onChange([...photos, ...good.slice(0, room)]);
                }} />
              <Icon name="plus" aria-hidden="true" />
              <span>{t("Add photo", "إضافة صورة")}</span>
            </label>
          </li>
        )}
      </ul>
      {message && <span id="car-photos-error" className={base.fieldError} role="alert">{message}</span>}
    </fieldset>
  );
}
