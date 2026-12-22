import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { options } from "../data";
import { FieldView, domId, type Binding } from "../fields";
import { vehicleStep } from "../listing";
import { idNumberCheck } from "../rules";
import { inThePast, notExpired } from "../rules";
import { partner } from "../store";
import { bi, type Errors, type FieldDef, type FlowData, type Item, type StepDef, type Translate, type UploadedFile, type Values } from "../types";
import { stepErrors } from "../validate";
import { Section } from "./upload";
import { Drawer } from "./layout";
import { mask, Rows, type Row } from "./review";
import styles from "./onboarding.module.css";

const newId = () => crypto.randomUUID().slice(0, 8);
export const vehicles = (data: FlowData): Item[] => data.lists.vehicles ?? [];
export const drivers = (data: FlowData): Item[] => data.lists.drivers ?? [];
export const vehicleName = (item: Values) => [item.brand, item.model].filter(Boolean).join(" ");
const photoIds = ["photoFront", "photoBack", "photoLeft", "photoRight", "photoExtra"];
const registrationTypes = options(["private", "Private", "خاصة"], ["commercial", "Commercial", "تجارية"]);
const conditions = options(["new", "New", "جديدة"], ["excellent", "Excellent", "ممتازة"], ["good", "Good", "جيدة"], ["fair", "Fair", "مقبولة"]);

/** A vehicle's drawer fields: the existing vehicle questions plus the registration design's extras. */
export function vehicleDefs(): { basic: FieldDef[]; registration: FieldDef[]; details: FieldDef[]; photos: FieldDef[]; all: FieldDef[] } {
  const base = vehicleStep().fields?.({}) ?? [];
  const get = (ids: string[]) => ids.map((id) => base.find((field) => field.id === id)).filter((field): field is FieldDef => Boolean(field));
  const basic = get(["brand", "model", "year", "category", "color", "seats", "transmission", "fuel"]);
  const registration = [
    ...get(["plate"]),
    { id: "registrationType", type: "select", icon: "document", label: bi("Registration Type", "نوع الترخيص"), options: registrationTypes } as FieldDef,
    { id: "registrationNumber", type: "text", icon: "document", label: bi("Registration Number", "رقم الترخيص"), ltr: true, maxLength: 30 } as FieldDef,
    ...get(["registrationExpiry", "insuranceCompany"]),
    { id: "policyNumber", type: "text", icon: "document", label: bi("Policy Number", "رقم الوثيقة"), ltr: true, maxLength: 30 } as FieldDef,
    ...get(["insuranceExpiry"]),
  ];
  const details = [...get(["vin", "luggage"]), { id: "condition", type: "select", icon: "shield", label: bi("Vehicle Condition", "حالة السيارة"), options: conditions } as FieldDef];
  const photos = get(photoIds);
  return { basic, registration, details, photos, all: [...basic, ...registration, ...details, ...photos] };
}
export const driverDefs = (assignable: { value: string; label: { en: string; ar: string } }[]): { personal: FieldDef[]; contact: FieldDef[]; licence: FieldDef[]; assignment: FieldDef[]; photo: FieldDef; all: FieldDef[] } => {
  const photo: FieldDef = { id: "photo", type: "file", round: true, accept: "images", sensitive: true, label: bi("Driver Photo", "صورة السائق") };
  const personal: FieldDef[] = [
    { id: "name", private: true, icon: "userOutline", type: "text", label: bi("Full Name", "الاسم الكامل"), autoComplete: "name" },
    { id: "nationality", icon: "globe", type: "country", label: bi("Nationality", "الجنسية") },
    { id: "idNumber", icon: "id", type: "text", label: bi("National ID / Iqama No.", "الرقم القومي / الإقامة"), sensitive: true, ltr: true, maxLength: 20, check: idNumberCheck },
    { id: "dob", icon: "calendar", type: "date", label: bi("Date of Birth", "تاريخ الميلاد"), sensitive: true, check: inThePast },
  ];
  const contact: FieldDef[] = [
    { id: "phone", private: true, icon: "phone", type: "phone", label: bi("Mobile Number", "رقم الموبايل") },
    { id: "altPhone", private: true, icon: "phone", type: "phone", label: bi("Alternate Phone", "هاتف بديل"), optional: true },
    { id: "email", private: true, icon: "mail", type: "email", label: bi("Email Address", "البريد الإلكتروني"), optional: true },
  ];
  const licence: FieldDef[] = [{ id: "licenceExpiry", icon: "calendar", type: "date", label: bi("Driving License Expiry Date", "تاريخ انتهاء رخصة القيادة"), sensitive: true, check: notExpired }];
  const assignment: FieldDef[] = [{ id: "vehicle", type: "select", icon: "car", label: bi("Assign Vehicle", "تعيين سيارة"), options: assignable.map((option) => ({ value: option.value, label: option.label })) }];
  return { personal, contact, licence, assignment, photo, all: [photo, ...personal, ...contact, ...licence, ...assignment] };
};
const assignable = (data: FlowData) => vehicles(data).map((item) => ({ value: item.id, label: bi(vehicleName(item) || "Vehicle", vehicleName(item) || "سيارة") }));
const definitionErrors = (defs: FieldDef[], values: Values, files: Record<string, UploadedFile[]>, t: Translate): Errors => {
  const step: StepDef = { title: bi("", ""), fields: () => defs };
  return stepErrors(step, { values, files, lists: {}, reached: 1 }, t);
};
export const vehicleFileKey = (id: string, slot: string) => `vehicles.${id}.${slot}`;
export const driverFileKey = (id: string, slot: string) => `drivers.${id}.${slot}`;
const itemFiles = (data: FlowData, kind: "vehicles" | "drivers", id: string, ids: string[]) => Object.fromEntries(ids.map((slot) => [slot, data.files[`${kind}.${id}.${slot}`] ?? []]));
export const vehicleComplete = (item: Item, data: FlowData, t: Translate) => Object.keys(definitionErrors(vehicleDefs().all, item, itemFiles(data, "vehicles", item.id, photoIds), t)).length === 0;
export const driverComplete = (item: Item, data: FlowData, t: Translate) => Object.keys(definitionErrors(driverDefs(assignable(data)).all, item, itemFiles(data, "drivers", item.id, ["photo"]), t)).length === 0 && vehicles(data).some((vehicle) => vehicle.id === item.vehicle);

/** Edits a copy of one list item; answers and files reach the flow only when it is saved. */
function useDraft(initialValues: Values, initialFiles: Record<string, UploadedFile[]>) {
  const [start] = useState(() => ({ values: initialValues, files: initialFiles }));
  const [values, setValues] = useState<Values>(initialValues);
  const [files, setFiles] = useState<Record<string, UploadedFile[]>>(initialFiles);
  const ids = (map: Record<string, UploadedFile[]>) => JSON.stringify(Object.keys(map).sort().map((key) => [key, (map[key] ?? []).map((file) => file.id)]).filter(([, list]) => (list as string[]).length));
  const entries = (map: Values) => JSON.stringify(Object.entries(map).filter(([key, value]) => value && key !== "id").sort());
  const dirty = entries(values) !== entries(start.values) || ids(files) !== ids(start.files);
  /** Photos added in this draft and never saved are released when the drawer closes. */
  const release = () => Object.values(files).flat().forEach((file) => { if (!Object.values(start.files).flat().some((old) => old.id === file.id)) URL.revokeObjectURL(file.url); });
  const binding: Binding = { values, key: (id) => id, set: (id, value) => setValues((old) => ({ ...old, [id]: value })), files: (id) => files[id] ?? [], setFiles: (id, next) => setFiles((old) => ({ ...old, [id]: next })) };
  return { values, files, dirty, release, binding };
}
type DrawerState = { mode: "add" | "edit" | "view"; id: string } | null;

function Grid({ defs, binding, errors }: { defs: FieldDef[]; binding: Binding; errors: Errors }) {
  return <div className={styles.fields}>{defs.map((field) => <FieldView key={field.id} field={field} binding={binding} error={errors[field.id]} />)}</div>;
}

function VehicleDrawer({ data, mode, id, onClose, onEdit }: { data: FlowData; mode: "add" | "edit" | "view"; id: string; onClose: () => void; onEdit: () => void }) {
  const { t } = useLocale();
  const defs = vehicleDefs();
  const existing = vehicles(data).find((item) => item.id === id);
  const draft = useDraft(existing ? { ...existing } : {}, itemFiles(data, "vehicles", id, photoIds));
  const [errors, setErrors] = useState<Errors>({});
  const close = () => { draft.release(); onClose(); };
  const save = () => {
    const found = definitionErrors(defs.all, draft.values, draft.files, t);
    if (Object.keys(found).length) { setErrors(found); window.setTimeout(() => document.getElementById(domId(Object.keys(found)[0]))?.focus(), 40); return; }
    partner.putItem("agency", "vehicles", { ...draft.values, id });
    for (const slot of photoIds) partner.setFiles("agency", vehicleFileKey(id, slot), draft.files[slot] ?? []);
    onClose();
  };
  if (mode === "view" && existing) {
    const label = (field: FieldDef): Row => { const raw = existing[field.id] ?? ""; const found = field.options?.find((option) => option.value === raw); return [t(field.label.en, field.label.ar), field.sensitive ? mask(raw) : found ? t(found.label.en, found.label.ar) : raw]; };
    return (
      <Drawer open title={t("Vehicle Details", "بيانات السيارة")} icon="car" dirty={false} onClose={onClose}
        footer={<><button type="button" className={styles.backButton} onClick={onClose}>{t("Close", "إغلاق")}</button><button type="button" className={styles.nextButton} onClick={onEdit}><Icon name="pencil" aria-hidden="true" />{t("Edit", "تعديل")}</button></>}>
        <Section title={vehicleName(existing)}><Rows rows={[...defs.basic, ...defs.registration, ...defs.details].map(label)} /></Section>
        <div className={styles.thumbRow}>{photoIds.flatMap((slot) => data.files[vehicleFileKey(id, slot)] ?? []).map((file) => <img key={file.id} src={file.url} alt="" width={96} height={72} />)}</div>
      </Drawer>
    );
  }
  return (
    <Drawer open title={mode === "add" ? t("Add Vehicle", "إضافة سيارة") : t("Edit Vehicle", "تعديل السيارة")} icon="car" dirty={draft.dirty} onClose={close}
      footer={<><button type="button" className={styles.backButton} onClick={() => (draft.dirty ? undefined : close())} data-cancel>{t("Cancel", "إلغاء")}</button><button type="button" className={styles.nextButton} onClick={save} data-save-vehicle><Icon name="check" aria-hidden="true" />{t("Save Vehicle", "حفظ السيارة")}</button></>}>
      <div className={styles.drawerForm} data-vehicle-form>
        <Section title={t("Basic Information", "المعلومات الأساسية")}><Grid defs={defs.basic} binding={draft.binding} errors={errors} /></Section>
        <Section title={t("Registration & Insurance", "الترخيص والتأمين")}><Grid defs={defs.registration} binding={draft.binding} errors={errors} /></Section>
        <Section title={t("Vehicle Details", "تفاصيل السيارة")}><Grid defs={defs.details} binding={draft.binding} errors={errors} /></Section>
        <Section title={t("Vehicle Photos", "صور السيارة")} note={t("JPG or PNG, up to 10 MB each. The four sides are required.", "JPG أو PNG حتى 10 ميجابايت لكل صورة. الجوانب الأربعة مطلوبة.")}>
          <div className={styles.photoGrid} data-variant="drawer">{defs.photos.map((field) => <FieldView key={field.id} field={field} binding={draft.binding} error={errors[field.id]} />)}</div>
        </Section>
      </div>
    </Drawer>
  );
}

function DriverDrawer({ data, mode, id, onClose, onEdit }: { data: FlowData; mode: "add" | "edit" | "view"; id: string; onClose: () => void; onEdit: () => void }) {
  const { t } = useLocale();
  const defs = driverDefs(assignable(data));
  const existing = drivers(data).find((item) => item.id === id);
  const draft = useDraft(existing ? { ...existing } : {}, itemFiles(data, "drivers", id, ["photo"]));
  const [errors, setErrors] = useState<Errors>({});
  const close = () => { draft.release(); onClose(); };
  const save = () => {
    const found = definitionErrors(defs.all, draft.values, draft.files, t);
    if (Object.keys(found).length) { setErrors(found); window.setTimeout(() => document.getElementById(domId(Object.keys(found)[0]))?.focus(), 40); return; }
    partner.putItem("agency", "drivers", { ...draft.values, id });
    partner.setFiles("agency", driverFileKey(id, "photo"), draft.files.photo ?? []);
    onClose();
  };
  if (mode === "view" && existing) {
    const photo = data.files[driverFileKey(id, "photo")]?.[0];
    const vehicle = vehicles(data).find((item) => item.id === existing.vehicle);
    return (
      <Drawer open title={t("Driver Details", "بيانات السائق")} icon="userOutline" dirty={false} onClose={onClose}
        footer={<><button type="button" className={styles.backButton} onClick={onClose}>{t("Close", "إغلاق")}</button><button type="button" className={styles.nextButton} onClick={onEdit}><Icon name="pencil" aria-hidden="true" />{t("Edit", "تعديل")}</button></>}>
        <div className={styles.reviewMedia}>{photo && <img src={photo.url} alt="" width={96} height={96} />}
          <Rows rows={[[t("Full Name", "الاسم الكامل"), existing.name], [t("National ID / Iqama No.", "الرقم القومي / الإقامة"), mask(existing.idNumber)], [t("Date of Birth", "تاريخ الميلاد"), existing.dob], [t("Mobile Number", "رقم الموبايل"), `${existing.phoneDial || "+20"} ${existing.phone ?? ""}`, "ltr"], [t("Email Address", "البريد الإلكتروني"), existing.email, "ltr"], [t("Assigned Vehicle", "السيارة المعيّنة"), vehicle ? vehicleName(vehicle) : t("Not assigned", "غير معيّنة")]]} /></div>
      </Drawer>
    );
  }
  return (
    <Drawer open title={mode === "add" ? t("Add Driver", "إضافة سائق") : t("Edit Driver", "تعديل السائق")} icon="userOutline" dirty={draft.dirty} onClose={close}
      footer={<><button type="button" className={styles.backButton} onClick={() => (draft.dirty ? undefined : close())} data-cancel>{t("Cancel", "إلغاء")}</button><button type="button" className={styles.nextButton} onClick={save} data-save-driver><Icon name="check" aria-hidden="true" />{mode === "add" ? t("Add Driver", "إضافة السائق") : t("Save Changes", "حفظ التغييرات")}</button></>}>
      <div className={styles.drawerForm} data-driver-form>
        <Section title={t("Personal Information", "البيانات الشخصية")}><FieldView field={defs.photo} binding={draft.binding} error={errors.photo} /><Grid defs={defs.personal} binding={draft.binding} errors={errors} /></Section>
        <Section title={t("Contact Information", "بيانات التواصل")}><Grid defs={defs.contact} binding={draft.binding} errors={errors} /></Section>
        <Section title={t("Driving License", "رخصة القيادة")}><Grid defs={defs.licence} binding={draft.binding} errors={errors} /></Section>
        <Section title={t("Assignment", "التعيين")} note={vehicles(data).length ? undefined : t("Add a vehicle first: a driver is assigned to one of your registered vehicles.", "أضف سيارة أولًا: يُعيَّن السائق لإحدى سياراتك المسجلة.")}><Grid defs={defs.assignment} binding={draft.binding} errors={errors} /></Section>
      </div>
    </Drawer>
  );
}

function ConfirmDelete({ name, onCancel, onConfirm }: { name: string; onCancel: () => void; onConfirm: () => void }) {
  const { t } = useLocale();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancel.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onCancel(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className={styles.confirmDelete} role="alertdialog" aria-label={t("Confirm delete", "تأكيد الحذف")}>
      <p>{t(`Delete ${name}? This removes its details and uploaded files from this application.`, `حذف ${name}؟ سيتم حذف بياناته وملفاته المرفوعة من هذا الطلب.`)}</p>
      <button type="button" ref={cancel} className={styles.backButton} onClick={onCancel}>{t("Cancel", "إلغاء")}</button>
      <button type="button" className={styles.dangerButton} onClick={onConfirm} data-confirm-delete>{t("Delete", "حذف")}</button>
    </div>
  );
}
const Actions = ({ name, onView, onEdit, onDelete }: { name: string; onView: () => void; onEdit: () => void; onDelete: () => void }) => {
  const { t } = useLocale();
  return (
    <div className={styles.rowActions}>
      <button type="button" className={styles.iconButton} onClick={onView} aria-label={t(`View ${name}`, `عرض ${name}`)}><Icon name="eye" aria-hidden="true" /></button>
      <button type="button" className={styles.iconButton} onClick={onEdit} aria-label={t(`Edit ${name}`, `تعديل ${name}`)}><Icon name="pencil" aria-hidden="true" /></button>
      <button type="button" className={styles.iconButton} data-danger="" onClick={onDelete} aria-label={t(`Delete ${name}`, `حذف ${name}`)}><Icon name="trash" aria-hidden="true" /></button>
    </div>
  );
};
const Pill = ({ ok, yes, no }: { ok: boolean; yes: string; no: string }) => <span className={styles.statusPill} data-status={ok ? "complete" : "incomplete"}>{ok ? yes : no}</span>;

export function VehiclesStep({ data, errors }: { data: FlowData; errors: Errors }) {
  const { t, locale } = useLocale();
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const list = vehicles(data);
  const doomed = list.find((item) => item.id === deleting);
  const remove = (id: string) => {
    // A driver assigned to this vehicle is left unassigned, never pointing at a vehicle that no longer exists.
    for (const driver of drivers(data)) if (driver.vehicle === id) partner.setItem("agency", "drivers", driver.id, "vehicle", "");
    partner.removeItem("agency", "vehicles", id);
    setDeleting(null);
  };
  const category = vehicleDefs().basic.find((field) => field.id === "category");
  return (
    <>
      <div className={styles.listHead}><p>{t("Add your company vehicles to be used for transportation services. You can add more than one vehicle.", "أضف سيارات شركتك لاستخدامها في خدمات النقل. يمكنك إضافة أكثر من سيارة.")}</p>
        <button type="button" id={domId("vehicles")} className={styles.addButton} onClick={() => setDrawer({ mode: "add", id: newId() })} data-add-vehicle><Icon name="plus" aria-hidden="true" />{t("Add Vehicle", "إضافة سيارة")}</button></div>
      {errors.vehicles && <p className={styles.error} role="alert">{errors.vehicles}</p>}
      {list.length === 0 ? (
        <div className={styles.empty} data-state="empty"><Icon name="car" aria-hidden="true" /><strong>{t("No vehicles yet", "لا توجد سيارات بعد")}</strong><span>{t("Add at least one vehicle to continue.", "أضف سيارة واحدة على الأقل للمتابعة.")}</span></div>
      ) : (
        <table className={styles.table} data-table="vehicles">
          <thead><tr><th>#</th><th>{t("Vehicle", "السيارة")}</th><th>{t("Plate No.", "رقم اللوحة")}</th><th>{t("Category", "الفئة")}</th><th>{t("Seats", "المقاعد")}</th><th>{t("Luggage", "الحقائب")}</th><th>{t("Completion", "الاكتمال")}</th><th>{t("Actions", "الإجراءات")}</th></tr></thead>
          <tbody>
            {list.map((item, index) => {
              const front = data.files[vehicleFileKey(item.id, "photoFront")]?.[0];
              const name = vehicleName(item) || t("Vehicle", "سيارة");
              const found = category?.options?.find((option) => option.value === item.category);
              return (
                <tr key={item.id} data-row={item.id} data-invalid={errors[`vehicles.${item.id}`] ? "" : undefined}>
                  <td data-label="#">{index + 1}</td>
                  <td data-label={t("Vehicle", "السيارة")}><div className={styles.cellVehicle}>{front ? <img src={front.url} alt="" width={56} height={40} /> : <span className={styles.noThumb}><Icon name="car" aria-hidden="true" /></span>}<span><strong><bdi>{name}</bdi></strong><small>{item.year} · {item.color}</small></span></div></td>
                  <td data-label={t("Plate No.", "رقم اللوحة")}><bdi dir="ltr">{item.plate}</bdi></td>
                  <td data-label={t("Category", "الفئة")}>{found ? t(found.label.en, found.label.ar) : ""}</td>
                  <td data-label={t("Seats", "المقاعد")}>{item.seats}</td>
                  <td data-label={t("Luggage", "الحقائب")}>{item.luggage}</td>
                  <td data-label={t("Completion", "الاكتمال")}><Pill ok={vehicleComplete(item, data, t)} yes={t("Complete", "مكتمل")} no={t("Incomplete", "غير مكتمل")} /></td>
                  <td data-label={t("Actions", "الإجراءات")}><Actions name={name} onView={() => setDrawer({ mode: "view", id: item.id })} onEdit={() => setDrawer({ mode: "edit", id: item.id })} onDelete={() => setDeleting(item.id)} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {Object.keys(errors).some((key) => key.startsWith("vehicles.")) && <p className={styles.error} role="alert">{t("Complete or fix the highlighted vehicles.", "أكمل أو صحّح السيارات المميزة.")}</p>}
      {doomed && <ConfirmDelete name={vehicleName(doomed) || t("this vehicle", "هذه السيارة")} onCancel={() => setDeleting(null)} onConfirm={() => remove(doomed.id)} />}
      <p className={styles.infoBar}><Icon name="info" aria-hidden="true" /><span>{t("Each vehicle needs its registration, insurance and photos. Its documents are uploaded in the Documents step.", "تحتاج كل سيارة إلى الترخيص والتأمين والصور. تُرفع مستنداتها في خطوة المستندات.")}</span></p>
      {drawer && <VehicleDrawer key={drawer.id + drawer.mode} data={data} mode={drawer.mode} id={drawer.id} onClose={() => setDrawer(null)} onEdit={() => setDrawer({ mode: "edit", id: drawer.id })} />}
      {void locale}
    </>
  );
}

export function DriversStep({ data, errors }: { data: FlowData; errors: Errors }) {
  const { t } = useLocale();
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const list = drivers(data);
  const doomed = list.find((item) => item.id === deleting);
  return (
    <>
      <div className={styles.listHead}><p>{t("Add your company drivers and assign each driver to a vehicle from your fleet.", "أضف سائقي شركتك وعيّن كل سائق لسيارة من أسطولك.")}</p>
        <button type="button" id={domId("drivers")} className={styles.addButton} onClick={() => setDrawer({ mode: "add", id: newId() })} data-add-driver><Icon name="plus" aria-hidden="true" />{t("Add Driver", "إضافة سائق")}</button></div>
      {errors.drivers && <p className={styles.error} role="alert">{errors.drivers}</p>}
      {list.length === 0 ? (
        <div className={styles.empty} data-state="empty"><Icon name="users" aria-hidden="true" /><strong>{t("No drivers yet", "لا يوجد سائقون بعد")}</strong><span>{vehicles(data).length ? t("Add at least one driver to continue.", "أضف سائقًا واحدًا على الأقل للمتابعة.") : t("Add your vehicles first, then add drivers.", "أضف سياراتك أولًا ثم السائقين.")}</span></div>
      ) : (
        <table className={styles.table} data-table="drivers">
          <thead><tr><th>#</th><th>{t("Driver", "السائق")}</th><th>{t("National ID / Iqama", "الرقم القومي / الإقامة")}</th><th>{t("Mobile Number", "رقم الموبايل")}</th><th>{t("Assigned Vehicle", "السيارة المعيّنة")}</th><th>{t("Status", "الحالة")}</th><th>{t("Actions", "الإجراءات")}</th></tr></thead>
          <tbody>
            {list.map((item, index) => {
              const photo = data.files[driverFileKey(item.id, "photo")]?.[0];
              const vehicle = vehicles(data).find((each) => each.id === item.vehicle);
              const name = item.name || t("Driver", "سائق");
              const ok = driverComplete(item, data, t);
              return (
                <tr key={item.id} data-row={item.id} data-invalid={errors[`drivers.${item.id}`] ? "" : undefined}>
                  <td data-label="#">{index + 1}</td>
                  <td data-label={t("Driver", "السائق")}><div className={styles.cellVehicle}>{photo ? <img className={styles.round} src={photo.url} alt="" width={40} height={40} /> : <span className={styles.noThumb}><Icon name="userOutline" aria-hidden="true" /></span>}<strong><bdi>{name}</bdi></strong></div></td>
                  <td data-label={t("National ID / Iqama", "الرقم القومي / الإقامة")}><bdi dir="ltr">{mask(item.idNumber)}</bdi></td>
                  <td data-label={t("Mobile Number", "رقم الموبايل")}><bdi dir="ltr">{item.phoneDial || "+20"} {item.phone}</bdi></td>
                  <td data-label={t("Assigned Vehicle", "السيارة المعيّنة")}>{vehicle ? <bdi>{vehicleName(vehicle)}</bdi> : <span className={styles.warnText}>{t("Not assigned", "غير معيّنة")}</span>}</td>
                  <td data-label={t("Status", "الحالة")}><Pill ok={ok} yes={t("Added", "تمت الإضافة")} no={t("Incomplete", "غير مكتمل")} /></td>
                  <td data-label={t("Actions", "الإجراءات")}><Actions name={name} onView={() => setDrawer({ mode: "view", id: item.id })} onEdit={() => setDrawer({ mode: "edit", id: item.id })} onDelete={() => setDeleting(item.id)} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {Object.keys(errors).some((key) => key.startsWith("drivers.")) && <p className={styles.error} role="alert">{t("Complete or fix the highlighted drivers.", "أكمل أو صحّح السائقين المميزين.")}</p>}
      {doomed && <ConfirmDelete name={doomed.name || t("this driver", "هذا السائق")} onCancel={() => setDeleting(null)} onConfirm={() => { partner.removeItem("agency", "drivers", doomed.id); setDeleting(null); }} />}
      <p className={styles.infoBar}><Icon name="info" aria-hidden="true" /><span>{t("You can add multiple drivers and assign each driver to one of your registered vehicles. Driver documents are uploaded in the next step.", "يمكنك إضافة عدة سائقين وتعيين كل سائق لإحدى سياراتك المسجلة. تُرفع مستندات السائقين في الخطوة التالية.")}</span></p>
      {drawer && <DriverDrawer key={drawer.id + drawer.mode} data={data} mode={drawer.mode} id={drawer.id} onClose={() => setDrawer(null)} onEdit={() => setDrawer({ mode: "edit", id: drawer.id })} />}
    </>
  );
}
