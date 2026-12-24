import { localIssue, type Translate } from "@/features/transportation-api/issues";
import { partner } from "../store";
import type { FlowData, FlowKey, Item, StepDef } from "../types";
import { stepErrors } from "../validate";
import { availability, type Availability } from "@/features/transportation-api/options-store";
import type { PartnerType } from "@/features/transportation-api/api";
import type { Application } from "../types";
import type { ApplicationSnapshot } from "@/features/transportation-api/schemas";
import { pumpUploads, saveApplication, saveDriver, saveVehicle, serverState, syncLinks, uploadsBusy, type Saved } from "./flow";

/* Orchestration of the documented calls for the two registrations. */
const done: Saved = { issue: null, fields: {} };
export type DraftResult = Saved & { number?: string };

/** Resolves when no chosen file is being or about to be uploaded (a file waiting for an expiry date does not hold it up). */
export async function waitForUploads(flow: FlowKey, t: Translate, timeoutMs = 300000): Promise<void> {
  const started = Date.now();
  do {
    pumpUploads(flow, t);
    await new Promise((resolve) => window.setTimeout(resolve, 250));
  } while (uploadsBusy(flow) && Date.now() - started < timeoutMs);
}
export const failedFiles = (flow: FlowKey) => Object.values(partner.get()[flow].files).flat().filter((file) => file.status === "failed").length;

/* ---------- Individual owner ---------- */
const first = (step: StepDef | undefined, data: FlowData, t: Translate) => (step ? stepErrors(step, data, t) : {});
/** Saves the owner, the vehicle, the driver and their link. `partial` (Save as Draft) saves only the parts that are complete. */
export async function syncOwner(data: FlowData, steps: StepDef[], t: Translate, partial = false): Promise<DraftResult> {
  const values = data.values;
  const own = steps[0] && first(steps[0], data, t);
  if (own && Object.keys(own).length) return { issue: localIssue("incomplete", t("Complete the owner details to save your application.", "أكمل بيانات المالك لحفظ طلبك.")), fields: own };
  if (values.drives !== "yes" && values.drives !== "no") return { issue: localIssue("incomplete", t("Choose who will drive the vehicle in Driver Details to save your application.", "اختر من سيقود السيارة في بيانات السائق لحفظ طلبك.")), fields: { drives: t("Select driver type.", "اختر نوع السائق.") } };
  let saved = await saveApplication("owner", values, t);
  if (saved.issue) return saved;
  const vehicleOk = !Object.keys(first(steps[1], data, t)).length;
  const driverItem = values.drives === "no" ? (data.lists.drivers ?? [])[0] : undefined;
  const driverOk = !Object.keys(first(steps[2], data, t)).length;
  if (!vehicleOk || !driverOk) {
    if (partial) return { ...done, number: serverState("owner").snapshot?.application_no };
    return { issue: localIssue("incomplete", t("Complete the vehicle and driver details to continue.", "أكمل بيانات السيارة والسائق للمتابعة.")), fields: { ...first(steps[1], data, t), ...first(steps[2], data, t) } };
  }
  saved = await saveVehicle("owner", "main", values, values.country, t);
  if (saved.issue) return saved;
  const driverLocal = driverItem ? driverItem.id : "own";
  saved = await saveDriver("owner", driverLocal, driverItem ?? values, t);
  if (saved.issue) return saved;
  saved = await syncLinks("owner", [["main", driverLocal]], t);
  if (saved.issue) return saved;
  pumpUploads("owner", t);
  return { ...done, number: serverState("owner").snapshot?.application_no };
}

/* ---------- Agency ---------- */
/** Company and representative details create the application; later calls keep it up to date. */
export async function syncAgencyPartner(data: FlowData, steps: StepDef[], t: Translate): Promise<DraftResult> {
  const found = { ...first(steps[0], data, t), ...first(steps[1], data, t) };
  if (Object.keys(found).length) return { issue: localIssue("incomplete", t("Complete the company and representative details to save your application.", "أكمل بيانات الشركة والممثل لحفظ طلبك.")), fields: found };
  const saved = await saveApplication("agency", data.values, t);
  if (saved.issue) return saved;
  pumpUploads("agency", t);
  return { ...done, number: serverState("agency").snapshot?.application_no };
}
/** Pairs each saved vehicle with each driver assigned to it (a driver item lists its vehicle ids in `vehicle`). */
export const agencyLinks = (drivers: Item[]): [string, string][] => drivers.flatMap((driver) => (driver.vehicle ?? "").split(",").filter(Boolean).map((vehicle): [string, string] => [vehicle, driver.id]));

/** Registration cannot go further when the chosen country and partner type are not open. */
export function closedFor(type: PartnerType, country: string, t: Translate): Saved | null {
  const state: Availability = availability(type, country);
  if (state === "ready") return null;
  const message = {
    policy: t("Registration is currently unavailable for the selected country and partner type.", "التسجيل غير متاح حاليًا للدولة ونوع الشريك المحددين."),
    unavailable: t("Registration is currently unavailable. Please try again later.", "التسجيل غير متاح حاليًا. حاول مرة أخرى لاحقًا."),
    error: t("We couldn't check whether registration is available for this country. Please try again.", "تعذر التحقق من إتاحة التسجيل لهذه الدولة. حاول مرة أخرى."),
    loading: t("Checking availability. Please try again in a moment.", "جارٍ التحقق من الإتاحة. حاول مرة أخرى بعد قليل."),
    unknown: t("Choose a country to continue.", "اختر الدولة للمتابعة."),
  }[state];
  return { issue: localIssue(state === "policy" ? "policy" : "unavailable", message), fields: {} };
}

/** The applicant's record of a server application (numbers and names only). */
export function applicationRecord(flow: FlowKey, snapshot: ApplicationSnapshot, title: string, facts: Application["facts"]): Application {
  return {
    id: snapshot.application_id, number: snapshot.application_no, status: snapshot.status, partner: flow, title, facts,
    submittedAt: snapshot.submitted_at ?? snapshot.updated_at ?? "", vehicles: snapshot.vehicles.length, drivers: snapshot.drivers.length, documents: snapshot.documents.length,
  };
}
