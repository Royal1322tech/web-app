import { useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { domId, type Binding } from "../fields";
import type { FieldDef, Translate, UploadedFile } from "../types";
import { acceptedTypes, MAX_FILE_BYTES } from "../validate";
import styles from "./onboarding.module.css";

type Kind = keyof typeof acceptedTypes;
/** Reads chosen files; wrong types or sizes are left out and explained. */
function readFiles(chosen: File[], kind: Kind, t: Translate): { files: UploadedFile[]; problem: string } {
  const valid = chosen.filter((file) => (acceptedTypes[kind] as readonly string[]).includes(file.type) && file.size <= MAX_FILE_BYTES);
  const problem = valid.length < chosen.length
    ? (kind === "images" ? t("Only JPG or PNG photos up to 10 MB are accepted.", "تُقبل صور JPG أو PNG حتى 10 ميجابايت فقط.") : t("Only PDF, JPG or PNG files up to 10 MB are accepted.", "تُقبل ملفات PDF أو JPG أو PNG حتى 10 ميجابايت فقط."))
    : "";
  return { problem, files: valid.map((file) => ({ id: crypto.randomUUID(), name: file.name, size: file.size, image: file.type.startsWith("image/"), url: URL.createObjectURL(file) })) };
}

interface Upload { id: string; kind: Kind; max: number; files: UploadedFile[]; onChange: (files: UploadedFile[]) => void }
function useUpload({ id, kind, max, files, onChange }: Upload) {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const replace = useRef<string | null>(null);
  const [problem, setProblem] = useState("");
  const [over, setOver] = useState(false);
  const take = (chosen: File[]) => {
    const { files: added, problem: found } = readFiles(chosen, kind, t);
    const target = replace.current;
    replace.current = null;
    let next = target && added[0] ? files.map((old) => (old.id === target ? added[0] : old)) : max === 1 ? added.slice(0, 1) : [...files, ...added];
    if (!added.length) next = files;
    setProblem(next.length > max ? t(`Up to ${max} files.`, `حتى ${max} ملفات.`) : found);
    next.slice(max).forEach((file) => URL.revokeObjectURL(file.url));
    if (added.length) onChange(next.slice(0, max));
  };
  return {
    t, over, setOver, problem, take,
    pick: (target: string | null = null) => { replace.current = target; input.current?.click(); },
    remove: (id: string) => { setProblem(""); onChange(files.filter((file) => file.id !== id)); },
    input: <input ref={input} type="file" className={styles.fileInput} accept={acceptedTypes[kind].join(",")} multiple={max > 1} data-file-input={id} tabIndex={-1} aria-hidden="true"
      onChange={(event) => { take([...(event.target.files ?? [])]); event.target.value = ""; }} />,
  };
}
const dropProps = (u: ReturnType<typeof useUpload>) => ({
  onDragOver: (event: React.DragEvent) => { event.preventDefault(); u.setOver(true); },
  onDragLeave: () => u.setOver(false),
  onDrop: (event: React.DragEvent) => { event.preventDefault(); u.setOver(false); u.take([...event.dataTransfer.files]); },
});

/** One file field of a FieldDef: a round photo, or a document / photo card. */
export function FileDef({ field, binding, error }: { field: FieldDef; binding: Binding; error?: string }) {
  const { t } = useLocale();
  const key = binding.key(field.id);
  const kind: Kind = field.accept ?? "documents";
  const max = field.maxFiles ?? 1;
  const files = binding.files(field.id);
  const u = useUpload({ id: key, kind, max, files, onChange: (next) => binding.setFiles(field.id, next) });
  const label = t(field.label.en, field.label.ar);
  const hint = field.hint ? t(field.hint.en, field.hint.ar) : kind === "images" ? t("JPG or PNG, up to 10 MB", "JPG أو PNG حتى 10 ميجابايت") : t("JPG, PNG or PDF (up to 10 MB)", "JPG أو PNG أو PDF (حتى 10 ميجابايت)");
  const message = u.problem || error;
  const id = domId(key);
  const mark = field.optional ? <small> {t("(optional)", "(اختياري)")}</small> : <span className={styles.star} aria-hidden="true"> *</span>;
  const first = files[0];
  if (field.round) {
    return (
      <div className={styles.photo} data-file-field={field.id} data-field={field.id} data-filled={first ? "" : undefined} {...dropProps(u)}>
        <button type="button" id={id} className={styles.photoCircle} onClick={() => u.pick(first?.id ?? null)} aria-describedby={message ? `${id}-error` : undefined} 
          aria-label={first ? t(`Replace ${label}`, `استبدال ${label}`) : t(`Upload ${label}`, `رفع ${label}`)} data-over={u.over || undefined}>
          {first ? <img src={first.url} alt="" /> : <><Icon name="camera" aria-hidden="true" /><span>{field.uploadLabel ? t(field.uploadLabel.en, field.uploadLabel.ar) : t("Upload Photo", "رفع صورة")}</span></>}
        </button>
        {u.input}
        <div className={styles.photoText}>
          <strong>{label}{mark}</strong><span>{hint}</span>
          {first && <span className={styles.fileLine}><bdi>{first.name}</bdi></span>}
          {first && <span className={styles.rowButtons}><button type="button" className={styles.linkButton} onClick={() => u.pick(first.id)}>{t("Replace", "استبدال")}</button><button type="button" className={styles.linkButton} data-danger="" onClick={() => u.remove(first.id)}>{t("Remove", "حذف")}</button></span>}
          {message && <p id={`${id}-error`} className={styles.error} role="alert">{message}</p>}
        </div>
      </div>
    );
  }
  return (
    <div className={styles.tile} data-file-field={field.id} data-field={field.id} data-filled={files.length ? "" : undefined} data-invalid={message ? "" : undefined} data-over={u.over || undefined} {...dropProps(u)}>
      {u.input}
      <div className={styles.tileBody}>
        {first?.image && !field.sensitive ? <img className={styles.tileThumb} src={first.url} alt="" /> : <span className={styles.tileIcon}><Icon name={first ? "check" : field.icon ?? (kind === "images" ? "camera" : "document")} aria-hidden="true" /></span>}
        <strong id={`${id}-label`}>{label}{mark}</strong>
        {!files.length && <small>{hint}</small>}
      </div>
      {files.length > 0 && (
        <ul className={styles.fileList}>
          {files.map((file) => (
            <li key={file.id}>
              {file.image && !field.sensitive && max > 1 && <img src={file.url} alt="" width={36} height={36} />}
              <span className={styles.fileLine}><bdi>{file.name}</bdi> · {Math.max(1, Math.round(file.size / 1024))} {t("KB", "ك.ب")}</span>
              <span className={styles.rowButtons}>
                <button type="button" className={styles.linkButton} onClick={() => u.pick(file.id)} aria-label={t(`Replace ${file.name}`, `استبدال ${file.name}`)}>{t("Replace", "استبدال")}</button>
                <button type="button" className={styles.linkButton} data-danger="" onClick={() => u.remove(file.id)} aria-label={t(`Remove ${file.name}`, `حذف ${file.name}`)}>{t("Remove", "حذف")}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {files.length < max && (
        <button type="button" id={id} className={styles.uploadButton} onClick={() => u.pick(null)} aria-describedby={message ? `${id}-error` : undefined} aria-label={t(`${files.length ? "Add" : "Upload"} ${label}`, `${files.length ? "إضافة" : "رفع"} ${label}`)}>
          <Icon name="upload" aria-hidden="true" />{files.length ? t("Add", "إضافة") : t("Upload", "رفع")}
        </button>
      )}
      {message && <p id={`${id}-error`} className={styles.error} role="alert">{message}</p>}
    </div>
  );
}

export function Section({ title, icon, note, children, ...rest }: { title?: string; icon?: IconName; note?: string; children: ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <section className={styles.section} {...rest}>
      {title && <h3>{icon && <Icon name={icon} aria-hidden="true" />}{title}</h3>}
      {note && <p className={styles.sectionNote}>{note}</p>}
      {children}
    </section>
  );
}

export interface SummaryGroup { label: string; have: number; need: number }
/** Required documents uploaded so far, by group; updates as files are added or removed. */
export function UploadSummary({ groups }: { groups: SummaryGroup[] }) {
  const { t } = useLocale();
  return (
    <div className={styles.uploadSummary} data-upload-summary>
      <h3>{t("Uploaded Documents Summary", "ملخص المستندات المرفوعة")}</h3>
      <ul>{groups.map((group) => {
        const done = group.have >= group.need;
        return <li key={group.label} data-done={done || undefined}><Icon name={done ? "check" : "clock"} aria-hidden="true" /><span>{group.label}</span><strong><bdi dir="ltr">{group.have}/{group.need}</bdi></strong></li>;
      })}</ul>
    </div>
  );
}
