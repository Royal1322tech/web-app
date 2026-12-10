import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { styles as base } from "../ui";
import { DOCUMENT_TYPES, fileProblem, MAX_PHOTOS, PHOTO_TYPES, type Option } from "./model";
import styles from "./list-car.module.css";

const Required = () => <span className={styles.required} aria-hidden="true"> *</span>;
const ErrorText = ({ id, error }: { id: string; error?: ReactNode }) => (error ? <span id={`${id}-error`} className={base.fieldError} role="alert">{error}</span> : null);
const describe = (id: string, error?: string) => ({ "aria-invalid": !!error, "aria-describedby": error ? `${id}-error` : undefined });

type FieldProps = { id: string; label: string; error?: string; required?: boolean; icon?: IconName; lead?: ReactNode };

/** Label, the control with its leading icon, and the error. */
function Field({ id, label, error, required, icon, lead, children }: FieldProps & { children: ReactNode }) {
  const leading = lead ?? (icon && <Icon name={icon} aria-hidden="true" />);
  return (
    <div className={styles.field}>
      <label htmlFor={id}><span>{label}{required && <Required />}</span></label>
      <div className={styles.control} data-lead={!!leading}>{leading}{children}</div>
      <ErrorText id={id} error={error} />
    </div>
  );
}

export function TextField({ id, label, error, required = true, icon, lead, value, onValue, suggestions, ...input }: FieldProps & { value: string; onValue: (value: string) => void; suggestions?: readonly string[] } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "id">) {
  return (
    <Field id={id} label={label} error={error} required={required} icon={icon} lead={lead}>
      <input id={id} className="input" required={required} value={value} list={suggestions ? `${id}-list` : undefined} onChange={(event) => onValue(event.target.value)} {...describe(id, error)} {...input} />
      {suggestions && <datalist id={`${id}-list`}>{suggestions.map((item) => <option key={item} value={item} />)}</datalist>}
    </Field>
  );
}

export function SelectField({ id, label, error, required = true, icon, lead, value, onValue, placeholder, options, disabled }: FieldProps & { value: string; onValue: (value: string) => void; placeholder?: string; options: { value: string; label: string }[]; disabled?: boolean }) {
  return (
    <Field id={id} label={label} error={error} required={required} icon={icon} lead={lead}>
      <select id={id} className="input" required={required} disabled={disabled} value={value} onChange={(event) => onValue(event.target.value)} {...describe(id, error)}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </Field>
  );
}

const dialFlags: Record<string, string> = { "+20": "eg", "+971": "ae", "+966": "sa", "+1": "us" };

export function PhoneField({ id, label, error, dial, phone, dialCodes, onDial, onPhone, disabled }: { id: string; label: string; error?: string; dial: string; phone: string; dialCodes: readonly string[]; onDial: (value: string) => void; onPhone: (value: string) => void; disabled?: boolean }) {
  const { t } = useLocale();
  return (
    <div className={styles.field}>
      <label htmlFor={id}><span>{label}<Required /></span></label>
      <div className={styles.phone} dir="ltr" data-invalid={!!error} data-disabled={disabled}>
        <span className={styles.dial}>
          {dialFlags[dial] ? <img src={`/flags/${dialFlags[dial]}.svg`} alt="" width={22} height={22} /> : <Icon name="globe" aria-hidden="true" />}
          <select aria-label={t("Country code", "رمز الدولة")} value={dial} disabled={disabled} onChange={(event) => onDial(event.target.value)}>
            {dialCodes.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
        </span>
        <input id={id} type="tel" inputMode="tel" autoComplete="tel-national" required disabled={disabled} placeholder={t("Enter phone number", "أدخل رقم الهاتف")} value={phone} onChange={(event) => onPhone(event.target.value)} {...describe(id, error)} />
      </div>
      <ErrorText id={id} error={error} />
    </div>
  );
}

export function CheckChips({ id, label, options, selected, onChange, error, required, icons, disabled }: { id: string; label: string; options: Option[]; selected: string[]; onChange: (next: string[]) => void; error?: string; required?: boolean; icons?: Record<string, IconName>; disabled?: boolean }) {
  const { locale } = useLocale();
  return (
    <fieldset className={styles.group} disabled={disabled} aria-describedby={error ? `${id}-error` : undefined}>
      <legend>{label}{required && <Required />}</legend>
      <div className={icons ? styles.chips : styles.dayChips}>
        {options.map((option) => (
          <label key={option.id} className={styles.chip}>
            <input type="checkbox" checked={selected.includes(option.id)} aria-invalid={!!error} onChange={(event) => onChange(event.target.checked ? [...selected, option.id] : selected.filter((item) => item !== option.id))} />
            {icons?.[option.id] && <Icon name={icons[option.id]} aria-hidden="true" />}
            <span>{locale === "ar" ? option.ar : option.en}</span>
          </label>
        ))}
      </div>
      <ErrorText id={id} error={error} />
    </fieldset>
  );
}

export function ChoiceCards({ name, label, value, onChange, choices }: { name: string; label: string; value: string; onChange: (value: string) => void; choices: { value: string; icon?: IconName; title: string; text?: string }[] }) {
  return (
    <fieldset className={styles.group}>
      <legend>{label}<Required /></legend>
      <div className={styles.choices}>
        {choices.map((choice) => (
          <label key={choice.value} className={styles.choice}>
            <input type="radio" name={name} value={choice.value} checked={value === choice.value} onChange={() => onChange(choice.value)} />
            {choice.icon && <Icon name={choice.icon} aria-hidden="true" />}
            <span><strong>{choice.title}</strong>{choice.text && <small>{choice.text}</small>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Slot = { id: string; label: string; file: File | null; onFile: (file: File | null) => void; error?: string };

/** One file input: checks type and size; the file stays in memory on this page. */
function FileSlot({ slot, action, className, describedBy }: { slot: Slot; action: string; className: string; describedBy: string }) {
  const { t } = useLocale();
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const message = problem ?? slot.error;
  return (
    <div className={styles.slot}>
      <label className={className}>
        <input ref={input} id={slot.id} type="file" accept={DOCUMENT_TYPES.join(",")} aria-label={slot.label} aria-invalid={!!message} aria-describedby={message ? `${slot.id}-error` : describedBy}
          onChange={(event) => {
            const next = event.target.files?.[0];
            event.target.value = "";
            if (!next) return;
            const found = fileProblem(next, DOCUMENT_TYPES, t);
            setProblem(found);
            if (!found) slot.onFile(next);
          }} />
        <Icon name="upload" aria-hidden="true" />
        <span>{action}</span>
      </label>
      {slot.file && (
        <div className={styles.fileName}>
          <Icon name="check" aria-hidden="true" />
          <bdi>{slot.file.name}</bdi>
          <button type="button" className={base.iconButton} aria-label={t(`Remove ${slot.label}`, `إزالة ${slot.label}`)} onClick={() => { setProblem(null); slot.onFile(null); input.current?.focus(); }}><Icon name="trash" aria-hidden="true" /></button>
        </div>
      )}
      <ErrorText id={slot.id} error={message} />
    </div>
  );
}

/** Driver step: icon, name and a small upload button. */
export function UploadTile({ icon, hint, required, ...slot }: Slot & { icon: IconName; hint: string; required?: boolean }) {
  const { t } = useLocale();
  return (
    <div className={styles.tile} data-upload={slot.id} data-filled={!!slot.file}>
      <Icon name={icon} aria-hidden="true" />
      <strong>{slot.label}{required && <Required />}</strong>
      <span id={`${slot.id}-hint`} className="sr-only">{hint}</span>
      <FileSlot slot={slot} describedBy={`${slot.id}-hint`} className={styles.tileButton} action={slot.file ? t("Replace", "استبدال") : t("Upload", "رفع")} />
    </div>
  );
}

/** Documents step: what the document is, then one drop area per file it needs. */
export function UploadCard({ icon, title, hint, required, slots }: { icon: IconName; title: string; hint: string; required?: boolean; slots: (Slot & { action?: string })[] }) {
  const { t } = useLocale();
  const filled = slots.every((slot) => slot.file);
  const hintId = `${slots[0].id}-hint`;
  return (
    <div className={styles.upload} data-upload={slots[0].id} data-filled={filled}>
      <div className={styles.uploadHead}><Icon name={filled ? "check" : icon} aria-hidden="true" /><div><strong>{title}{required && <Required />}</strong><small id={hintId}>{hint}</small></div></div>
      <div className={styles.dropRow}>
        {slots.map((slot) => <FileSlot key={slot.id} slot={slot} describedBy={hintId} className={styles.drop} action={slot.action ?? (slot.file ? t("Replace File", "استبدال الملف") : t("Upload File", "رفع ملف"))} />)}
      </div>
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
  const [problem, setProblem] = useState<string | null>(null);
  const message = problem ?? error;
  const empty = MAX_PHOTOS - photos.length;
  const add = <><Icon name="plus" aria-hidden="true" /><span>{t("Add Photo", "إضافة صورة")}</span></>;
  return (
    <fieldset className={styles.photoPanel} aria-describedby="car-photos-help">
      <legend className="sr-only">{t("Vehicle photos", "صور السيارة")}</legend>
      <div className={styles.photoHead} aria-hidden="true"><Icon name="image" /><strong>{t("Vehicle Photos", "صور السيارة")}<Required /></strong></div>
      <p id="car-photos-help" className={styles.help}>{t(`Add high-quality photos (up to ${MAX_PHOTOS}). JPG, PNG or WebP, 5 MB each.`, `أضف صورًا عالية الجودة (حتى ${MAX_PHOTOS}). JPG أو PNG أو WebP، حتى 5 ميجابايت لكل صورة.`)}</p>
      <ul className={styles.photos}>
        {photos.map((file, index) => <Photo key={`${file.name}-${file.size}-${file.lastModified}-${index}`} file={file} index={index} onRemove={() => onChange(photos.filter((_, at) => at !== index))} />)}
        {empty > 0 && (
          <li>
            <label className={styles.addPhoto}>
              <input id="car-photos" type="file" multiple accept={PHOTO_TYPES.join(",")} aria-label={t("Add photo", "إضافة صورة")} aria-invalid={!!message} aria-describedby={message ? "car-photos-error" : "car-photos-help"}
                onChange={(event) => {
                  const chosen = [...(event.target.files ?? [])];
                  event.target.value = "";
                  const good = chosen.filter((file) => !fileProblem(file, PHOTO_TYPES, t));
                  const bad = chosen.find((file) => fileProblem(file, PHOTO_TYPES, t));
                  setProblem(bad ? fileProblem(bad, PHOTO_TYPES, t) : good.length > empty ? t(`Only ${MAX_PHOTOS} photos can be added.`, `يمكن إضافة ${MAX_PHOTOS} صور فقط.`) : null);
                  if (good.length) onChange([...photos, ...good.slice(0, empty)]);
                }} />
              {add}
            </label>
          </li>
        )}
        {/* The other free places open the same file chooser; the one input above serves the keyboard. */}
        {Array.from({ length: Math.max(empty - 1, 0) }, (_, index) => <li key={`free-${index}`} aria-hidden="true"><label htmlFor="car-photos" className={styles.addPhoto}>{add}</label></li>)}
      </ul>
      <ErrorText id="car-photos" error={message} />
    </fieldset>
  );
}
