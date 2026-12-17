import { useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useLocale } from "@/features/localization/locale-provider";
import { countryChoices, dialChoices } from "./data";
import styles from "./partner.module.css";
import { acceptedTypes, MAX_FILE_BYTES } from "./validate";
import type { Errors, FieldDef, FlowKey, Item, ListDef, UploadedFile, Values } from "./types";
import { partner } from "./store";

export const domId = (key: string) => `pf-${key.replaceAll(".", "-")}`;

/** Where a field reads and writes: a flow's own answers, or one item of a repeatable list. */
export interface Binding {
  values: Values;
  set: (id: string, value: string) => void;
  files: (id: string) => UploadedFile[];
  setFiles: (id: string, files: UploadedFile[]) => void;
  key: (id: string) => string;
}
export const flowBinding = (flow: FlowKey, values: Values, files: Record<string, UploadedFile[]>): Binding => ({
  values, key: (id) => id,
  set: (id, value) => partner.setValue(flow, id, value),
  files: (id) => files[id] ?? [],
  setFiles: (id, list) => partner.setFiles(flow, id, list),
});
const itemBinding = (flow: FlowKey, list: string, item: Item, files: Record<string, UploadedFile[]>): Binding => ({
  values: item, key: (id) => `${list}.${item.id}.${id}`,
  set: (id, value) => partner.setItem(flow, list, item.id, id, value),
  files: (id) => files[`${list}.${item.id}.${id}`] ?? [],
  setFiles: (id, next) => partner.setFiles(flow, `${list}.${item.id}.${id}`, next),
});

function FileField({ field, binding, error }: { field: FieldDef; binding: Binding; error?: string }) {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const replaceId = useRef<string | null>(null);
  const [problem, setProblem] = useState("");
  const [over, setOver] = useState(false);
  const key = binding.key(field.id);
  const id = domId(key);
  const kind = field.accept ?? "documents";
  const max = field.maxFiles ?? 1;
  const files = binding.files(field.id);
  const add = (chosen: File[]) => {
    const valid = chosen.filter((file) => (acceptedTypes[kind] as readonly string[]).includes(file.type) && file.size <= MAX_FILE_BYTES);
    const rejected = valid.length < chosen.length
      ? (kind === "images" ? t("Only JPG or PNG photos up to 10 MB are accepted.", "تُقبل صور JPG أو PNG حتى 10 ميجابايت فقط.") : t("Only PDF, JPG or PNG files up to 10 MB are accepted.", "تُقبل ملفات PDF أو JPG أو PNG حتى 10 ميجابايت فقط."))
      : "";
    const added = valid.map((file) => ({ id: crypto.randomUUID(), name: file.name, size: file.size, image: file.type.startsWith("image/"), url: URL.createObjectURL(file) }));
    const target = replaceId.current;
    replaceId.current = null;
    let next = target && added[0] ? files.map((old) => (old.id === target ? added[0] : old)) : max === 1 ? added.slice(0, 1) : [...files, ...added];
    if (!added.length) next = files;
    setProblem(next.length > max ? t(`Up to ${max} files.`, `حتى ${max} ملفات.`) : rejected);
    next.slice(max).forEach((file) => URL.revokeObjectURL(file.url));
    if (added.length) binding.setFiles(field.id, next.slice(0, max));
  };
  const pick = (replace: string | null) => { replaceId.current = replace; input.current?.click(); };
  const message = problem || error;
  return (
    <div className={`${styles.field} ${field.wide ? styles.wide : ""}`} data-file-field={field.id} data-field={field.id} data-tile={field.tile ? kind : undefined} data-filled={files.length > 0 || undefined}>
      {field.tile && <Icon name={field.icon ?? (kind === "images" ? "plus" : "document")} aria-hidden="true" data-tile-icon />}
      <span id={`${id}-label`} className={styles.label}>{t(field.label.en, field.label.ar)}{field.optional ? <small> {t("(optional)", "(اختياري)")}</small> : <span aria-hidden="true"> *</span>}</span>
      <div className={styles.drop} data-over={over} data-invalid={message ? true : undefined}
        onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); add([...event.dataTransfer.files]); }}>
        <input ref={input} type="file" className={styles.fileInput} tabIndex={-1} aria-hidden="true" multiple={max > 1}
          accept={acceptedTypes[kind].join(",")} data-file-input={key} onChange={(event) => { add([...(event.target.files ?? [])]); event.target.value = ""; }} />
        {files.length > 0 && (
          <ul className={styles.files}>
            {files.map((file) => (
              <li key={file.id}>
                {file.image ? <img src={file.url} alt="" width={56} height={56} /> : <span className={styles.docIcon}><Icon name="document" aria-hidden="true" /></span>}
                <span className={styles.fileName}><bdi>{file.name}</bdi><small>{Math.max(1, Math.round(file.size / 1024))} {t("KB", "ك.ب")}</small></span>
                <button type="button" className={styles.linkButton} onClick={() => pick(file.id)} aria-label={t(`Replace ${file.name}`, `استبدال ${file.name}`)}>{t("Replace", "استبدال")}</button>
                <button type="button" className={styles.iconButton} onClick={() => { setProblem(""); binding.setFiles(field.id, files.filter((old) => old.id !== file.id)); }} aria-label={t(`Remove ${file.name}`, `حذف ${file.name}`)}><Icon name="trash" aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
        {files.length < max && (
          <button type="button" id={id} className="button button--outline" onClick={() => pick(null)} aria-describedby={`${id}-label ${id}-hint${message ? ` ${id}-error` : ""}`}>
            <Icon name="upload" aria-hidden="true" />{field.tile ? (kind === "images" ? t("Add photo", "إضافة صورة") : t("Upload File", "رفع ملف")) : t("Choose file", "اختيار ملف")}
          </button>
        )}
        <small id={`${id}-hint`} className={styles.hint}>{kind === "images" ? t("JPG or PNG, up to 10 MB. Drag and drop works too.", "JPG أو PNG حتى 10 ميجابايت. ويمكنك السحب والإفلات.") : t("PDF, JPG or PNG, up to 10 MB. Drag and drop works too.", "PDF أو JPG أو PNG حتى 10 ميجابايت. ويمكنك السحب والإفلات.")}</small>
      </div>
      {message && <span id={`${id}-error`} className={styles.error} role="alert">{message}</span>}
    </div>
  );
}

const adorn = (field: FieldDef, control: React.ReactNode) => (field.icon || field.unit
  ? <span data-adorned>{field.icon && <Icon name={field.icon} aria-hidden="true" />}{field.unit && <span aria-hidden="true">{field.unit}</span>}{control}</span>
  : control);

export function FieldView({ field, binding, error }: { field: FieldDef; binding: Binding; error?: string }) {
  const { t, locale } = useLocale();
  const id = domId(binding.key(field.id));
  const value = binding.values[field.id] ?? "";
  const label = t(field.label.en, field.label.ar);
  const hint = field.hint ? t(field.hint.en, field.hint.ar) : "";
  const describe = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  const aria = { id, "aria-invalid": error ? true : undefined, "aria-describedby": describe, "aria-required": field.optional ? undefined : true };
  const mark = field.optional ? <small> {t("(optional)", "(اختياري)")}</small> : <span aria-hidden="true"> *</span>;
  const under = <>{hint && <small id={`${id}-hint`} className={styles.hint}>{hint}</small>}{error && <span id={`${id}-error`} className={styles.error} role="alert">{error}</span>}</>;
  const wrap = `${styles.field} ${field.wide ? styles.wide : ""}`;
  if (field.type === "heading") return <h3 className={styles.subheading}>{label}</h3>;
  if (field.type === "note") return <p className={styles.note} role="note"><Icon name="info" aria-hidden="true" /><span>{label}</span></p>;
  if (field.type === "file") return <FileField field={field} binding={binding} error={error} />;
  if (field.type === "checkbox") return (
    <div className={`${styles.field} ${styles.wide}`} data-field={field.id} data-toggle={field.toggle || undefined}>
      <label className={styles.check} htmlFor={id}><input type="checkbox" {...aria} role={field.toggle ? "switch" : undefined} checked={value === "1"} onChange={(event) => binding.set(field.id, event.target.checked ? "1" : "")} /><span>{label}</span></label>
      {under}
    </div>
  );
  if (field.type === "radio" || field.type === "checks") {
    const chosen = value ? value.split(",") : [];
    const many = field.type === "checks";
    return (
      <fieldset className={`${styles.field} ${styles.wide} ${styles.group}`} aria-describedby={describe} data-field={field.id}>
        <legend className={styles.label}>{label}{mark}</legend>
        <div className={styles.choices}>
          {field.options?.map((option, index) => (
            <label key={option.value} className={styles.choice}>
              <input type={many ? "checkbox" : "radio"} id={index === 0 ? id : `${id}-${option.value}`} name={id} checked={chosen.includes(option.value)} aria-invalid={error ? true : undefined}
                onChange={(event) => binding.set(field.id, many ? (event.target.checked ? [...chosen, option.value] : chosen.filter((item) => item !== option.value)).join(",") : option.value)} />
              <span>{t(option.label.en, option.label.ar)}{option.hint && <small>{t(option.hint.en, option.hint.ar)}</small>}</span>
            </label>
          ))}
        </div>
        {under}
      </fieldset>
    );
  }
  const set = (next: string) => binding.set(field.id, next);
  return (
    <div className={wrap} data-field={field.id}>
      <label className={styles.label} htmlFor={id}>{label}{mark}</label>
      {(field.type === "phone" ? (node: React.ReactNode) => node : (node: React.ReactNode) => adorn(field, node))(field.type === "country" ? (
        <SearchableSelect id={id} label={label} value={value} options={countryChoices(locale === "ar" ? "ar" : "en")} onChange={set} invalid={!!error} describedBy={describe}
          placeholder={t("Search or select country", "ابحث عن الدولة أو اخترها")} emptyMessage={t("No countries match your search.", "لا توجد دول مطابقة للبحث.")}
          resultsMessage={(count) => t(`${count} results available`, `${count} نتيجة متاحة`)} />
      ) : field.type === "select" ? (
        <select {...aria} value={value} onChange={(event) => set(event.target.value)}>
          <option value="">{t("Select", "اختر")}</option>
          {field.options?.map((option) => <option key={option.value} value={option.value}>{t(option.label.en, option.label.ar)}</option>)}
        </select>
      ) : field.type === "textarea" ? (
        <><textarea {...aria} className="input" value={value} maxLength={field.maxLength ?? 500} onChange={(event) => set(event.target.value)} /><small className={styles.count} aria-hidden="true">{value.length}/{field.maxLength ?? 500}</small></>
      ) : field.type === "phone" ? (
        <div className={styles.phone}>
          <div dir="ltr" className={styles.dial} data-dial>
            <SearchableSelect id={`${id}-dial`} inputLabel={t(`${label}: country code`, `${label}: رمز الدولة`)} label={t("Country codes", "رموز الدول")} value={binding.values[`${field.id}Dial`] || "+20"} options={dialChoices(locale === "ar" ? "ar" : "en")}
              onChange={(next) => binding.set(`${field.id}Dial`, next)} placeholder="+20" emptyMessage={t("No codes match.", "لا توجد رموز مطابقة.")} resultsMessage={(count) => t(`${count} results available`, `${count} نتيجة متاحة`)} />
          </div>
          {adorn(field, <input {...aria} className="input" type="tel" inputMode="tel" dir="ltr" value={value} maxLength={20} onChange={(event) => set(event.target.value)} autoComplete="tel-national" />)}
        </div>
      ) : (
        <input {...aria} className="input" type={field.type === "number" ? "text" : field.type} inputMode={field.type === "number" ? "decimal" : undefined} dir={field.ltr || field.type === "email" || field.type === "number" ? "ltr" : undefined}
          value={value} maxLength={field.maxLength ?? 160} autoComplete={field.autoComplete ?? "off"} onChange={(event) => set(event.target.value)} list={field.suggestions?.length ? `${id}-suggestions` : undefined} />
      ))}
      {!!field.suggestions?.length && <datalist id={`${id}-suggestions`}>{field.suggestions.map((item) => <option key={item.en} value={t(item.en, item.ar)} />)}</datalist>}
      {under}
    </div>
  );
}

/** A repeatable group (drivers, locations, price periods): add, edit and remove items. */
export function ListEditor({ flow, list, items, files, errors }: { flow: FlowKey; list: ListDef; items: Item[]; files: Record<string, UploadedFile[]>; errors: Errors }) {
  const { t } = useLocale();
  const uid = useId();
  const name = t(list.itemName.en, list.itemName.ar);
  return (
    <section className={styles.list} aria-labelledby={`${uid}-title`} data-list={list.key}>
      <h3 id={`${uid}-title`} className={styles.subheading}>{t(list.title.en, list.title.ar)}</h3>
      {items.length === 0 && list.emptyText && <p className={styles.hint}>{t(list.emptyText.en, list.emptyText.ar)}</p>}
      {items.map((item, index) => {
        const binding = itemBinding(flow, list.key, item, files);
        return (
          <div key={item.id} className={styles.item} role="group" aria-label={`${name} ${index + 1}`} data-list-item>
            <div className={styles.itemHead}><strong>{name} {index + 1}</strong>
              <button type="button" className={styles.iconButton} aria-label={t(`Remove ${name} ${index + 1}`, `حذف ${name} ${index + 1}`)} onClick={() => { partner.removeItem(flow, list.key, item.id); window.setTimeout(() => document.getElementById(domId(list.key))?.focus(), 0); }}><Icon name="trash" aria-hidden="true" /></button>
            </div>
            <div className={styles.grid}>{list.fields(item).map((field) => <FieldView key={field.id} field={field} binding={binding} error={errors[binding.key(field.id)]} />)}</div>
          </div>
        );
      })}
      {errors[list.key] && <span className={styles.error} role="alert">{errors[list.key]}</span>}
      <div><button type="button" id={domId(list.key)} className="button button--outline" disabled={list.max !== undefined && items.length >= list.max} onClick={() => partner.addItem(flow, list.key, { id: crypto.randomUUID().slice(0, 8) })}><Icon name="plus" aria-hidden="true" />{t(list.addLabel.en, list.addLabel.ar)}</button></div>
    </section>
  );
}
