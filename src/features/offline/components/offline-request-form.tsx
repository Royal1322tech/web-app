import { useId, useState, type FormEvent } from "react";
import { Icon } from "@/components/ui/icon";
import { useB2BSession } from "@/features/auth/b2b-session";
import { SpecialRequestsField } from "@/features/bookings/special-requests-field";
import { combineSpecialRequests, emptySpecialRequests, type SpecialRequestsValue } from "@/features/bookings/special-request-presets";
import { CustomerPicker, validateCustomerChoice, type CustomerChoice, type CustomerErrors } from "@/features/customers/customer-picker";
import { newCustomerBody } from "@/features/customers/b2b-customers";
import { SPECIAL_REQUESTS_MAX, guestSlots, isContactPhone, isEmail, specialRequestsLength } from "@/features/hotels/api/b2b-booking-draft";
import { useLocale } from "@/features/localization/locale-provider";
import type { OfflinePaymentMode, OfflineSubmission, StayRoom } from "../api/b2b-offline";
import styles from "@/features/hotels/components/hotel-rooms-page.module.css";
import cls from "./offline.module.css";

/** The offline contract's guest name limit (first and last name). */
const NAME_MAX = 100;
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
export type OfflineDetails = DistributiveOmit<OfflineSubmission, "quote_token" | "accepted_total_minor" | "accepted_policy_version">;
type Names = Record<string, { first: string; last: string }>;
type FieldErrors = Record<string, { first?: string; last?: string }>;
type ContactErrors = { email?: string; phone?: string };

/**
 * Guest and contact details, the same step as supplier bookings. It stays mounted while the price or
 * terms are refreshed, so nothing entered is lost. Submitting returns the server's field errors, if any.
 */
export function OfflineRequestForm({ rooms, nationality, bank, total, hidden, busy, blocked, headingId, onBack, onSubmit, children }: {
  rooms: StayRoom[];
  /** The stay's nationality (two letters), sent as each guest's `nationality_code`. */
  nationality: string;
  /** Bank transfer is offered only when the backend's bank accounts are available for USD. */
  bank: "ready" | "checking" | "unavailable";
  /** The quote's total as the backend priced it, shown beside the payment choice. */
  total: string;
  hidden: boolean;
  busy: boolean;
  /** An earlier request's outcome is unknown, or the price has expired: nothing new may be sent. */
  blocked: boolean;
  headingId: string;
  onBack: () => void;
  onSubmit: (details: OfflineDetails) => Promise<Readonly<Record<string, readonly string[]>> | null>;
  /** The failure message, shown beside the submit button. */
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  const session = useB2BSession();
  const identity = session.status === "active" ? session.identity : null;
  const id = useId();
  const slots = guestSlots(rooms);
  const [names, setNames] = useState<Names>({});
  const [lead, setLead] = useState(slots.find((slot) => slot.type === "adult")?.key ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [contact, setContact] = useState({ email: identity?.user.email ?? "", phone: (identity?.user as { phone?: string | null } | undefined)?.phone ?? "" });
  const [contactErrors, setContactErrors] = useState<ContactErrors>({});
  const [customer, setCustomer] = useState<CustomerChoice>({ mode: "existing", customer: null });
  const [customerErrors, setCustomerErrors] = useState<CustomerErrors>({});
  const [requests, setRequests] = useState<SpecialRequestsValue>(emptySpecialRequests);
  const [method, setMethod] = useState<OfflinePaymentMode>("pay_now");
  const chosen: OfflinePaymentMode = method === "bank_transfer" && bank === "ready" ? "bank_transfer" : "pay_now";
  const [requestsErrors, setRequestsErrors] = useState<string[]>([]);

  const focus = (selector: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || blocked) return;
    const found: FieldErrors = {};
    const nameIssue = (value: string, missing: string) => !value ? missing : value.length > NAME_MAX ? t(`Use ${NAME_MAX} characters or fewer.`, `استخدم ${NAME_MAX} حرفًا أو أقل.`) : undefined;
    const guests = slots.map((slot) => {
      const first = (names[slot.key]?.first ?? "").trim(), last = (names[slot.key]?.last ?? "").trim();
      const issue = { first: nameIssue(first, t("Enter the first name.", "أدخل الاسم الأول.")), last: nameIssue(last, t("Enter the last name.", "أدخل اسم العائلة.")) };
      if (issue.first || issue.last) found[slot.key] = issue;
      return { first_name: first, last_name: last, guest_type: slot.type, room_index: slot.room - 1, is_lead: slot.key === lead, nationality_code: nationality.toUpperCase(), ...(slot.type === "child" && slot.age !== undefined ? { age: slot.age } : {}) };
    });
    const email = contact.email.trim(), phone = contact.phone.trim();
    const foundContact: ContactErrors = {
      email: !email ? t("Enter the agency contact email.", "أدخل بريد التواصل للوكالة.") : !isEmail(email) ? t("Enter a valid email address.", "أدخل بريدًا إلكترونيًا صحيحًا.") : undefined,
      phone: !phone ? t("Enter the agency contact phone.", "أدخل هاتف التواصل للوكالة.") : !isContactPhone(phone) ? t("Use 5–35 digits, spaces, + ( ) or -.", "استخدم من 5 إلى 35 رقمًا أو مسافة أو + ( ) -.") : undefined,
    };
    const special = combineSpecialRequests(requests)?.trim() || null;
    const tooLong = !!special && specialRequestsLength(special) > SPECIAL_REQUESTS_MAX;
    const foundCustomer = validateCustomerChoice(customer, t);
    setErrors(found);
    setContactErrors(foundContact);
    setCustomerErrors(foundCustomer);
    setRequestsErrors(tooLong ? [t(`Use ${SPECIAL_REQUESTS_MAX} characters or fewer.`, `استخدم ${SPECIAL_REQUESTS_MAX} حرفًا أو أقل.`)] : []);
    const firstName = Object.keys(found)[0];
    if (Object.keys(foundCustomer).length) return void focus("[data-offline-form] [data-customer-picker] input");
    if (foundContact.email || foundContact.phone) return void focus(`[id="${id}-contact-${foundContact.email ? "email" : "phone"}"]`);
    if (firstName) return void focus(`[id="${id}-${firstName}-${found[firstName].first ? "first" : "last"}"]`);
    if (tooLong) return void focus(`[id="${id}-requests"]`);

    const fields = await onSubmit({
      ...(customer.mode === "existing" ? { customer_id: customer.customer!.id } : { customer: newCustomerBody(customer) }),
      contact_email: email,
      contact_phone: phone,
      special_requests: special,
      guests,
      // The wallet flow stays exactly as before: payment_mode is sent only for a bank transfer.
      ...(chosen === "bank_transfer" ? { payment_mode: chosen } : {}),
    });
    if (!fields) return;
    // The server's field errors, mapped to local wording (its own text isn't shown).
    const mapped: FieldErrors = {};
    const customerFields: CustomerErrors = {};
    for (const field of Object.keys(fields)) {
      const guest = /^guests\.(\d+)\.(first_name|last_name)$/.exec(field);
      const slot = guest ? slots[Number(guest[1])] : undefined;
      if (slot) mapped[slot.key] = { ...mapped[slot.key], [guest![2] === "first_name" ? "first" : "last"]: t("Check this name.", "تحقق من هذا الاسم.") };
      if (field === "customer_id" || field === "customer") customerFields.customer = t("Choose a customer or enter a new one.", "اختر عميلًا أو أدخل عميلًا جديدًا.");
      if (field === "customer.first_name") customerFields.first_name = t("Check this name.", "تحقق من هذا الاسم.");
      if (field === "customer.last_name") customerFields.last_name = t("Check this name.", "تحقق من هذا الاسم.");
      if (field === "customer.email" || field === "customer.phone") customerFields.contact = t("Check the email or phone.", "تحقق من البريد أو الهاتف.");
    }
    setErrors(mapped);
    setCustomerErrors(customerFields);
    setContactErrors({ email: fields.contact_email ? t("Check the contact email.", "تحقق من بريد التواصل.") : undefined, phone: fields.contact_phone ? t("Check the contact phone.", "تحقق من هاتف التواصل.") : undefined });
    setRequestsErrors(fields.special_requests ? [t("Check the special requests.", "تحقق من الطلبات الخاصة.")] : []);
  }

  const required = <span className={styles.requiredMark} aria-hidden="true"> *</span>;
  const roomNumbers = [...new Set(slots.map((slot) => slot.room))];
  return (
    <form className={styles.stepCard} noValidate hidden={hidden} aria-busy={busy} aria-labelledby={headingId} onSubmit={(event) => void submit(event)} data-offline-form>
      <h2 id={headingId} tabIndex={-1} data-step-heading={!hidden || undefined}>{t("Who’s travelling?", "من المسافر؟")}</h2>
      <p className={styles.note}>{t("Enter every guest's name as on their passport, and choose the lead guest.", "أدخل اسم كل ضيف كما في جواز سفره، واختر الضيف الرئيسي.")}</p>
      <CustomerPicker value={customer} onChange={(next) => { setCustomer(next); setCustomerErrors({}); }} errors={customerErrors} disabled={busy} />
      <fieldset className={styles.draftRoom} disabled={busy}>
        <legend>{t("Guest & contact information", "معلومات الضيف والتواصل")}</legend>
        <div className={styles.contactRow}>
          {(["email", "phone"] as const).map((field) => (
            <label key={field} className={styles.guestField}>
              <span>{field === "email" ? t("Contact email", "بريد التواصل") : t("Contact phone", "هاتف التواصل")}{required}</span>
              <input id={`${id}-contact-${field}`} className="input" type={field === "email" ? "email" : "tel"} dir="ltr" autoComplete={field === "email" ? "email" : "tel"} maxLength={field === "email" ? 254 : 35}
                value={contact[field]} aria-invalid={!!contactErrors[field]} aria-describedby={contactErrors[field] ? `${id}-contact-${field}-error` : undefined}
                onChange={(event) => { setContact({ ...contact, [field]: event.target.value }); setContactErrors((current) => ({ ...current, [field]: undefined })); }} />
              {contactErrors[field] && <span id={`${id}-contact-${field}-error`} className="field-error" role="alert">{contactErrors[field]}</span>}
            </label>
          ))}
        </div>
      </fieldset>
      {roomNumbers.map((room) => (
        <fieldset key={room} className={styles.draftRoom} disabled={busy}>
          <legend>{roomNumbers.length > 1 ? t(`Room ${room} guests`, `ضيوف الغرفة ${room}`) : t("Guests", "الضيوف")}</legend>
          {slots.filter((slot) => slot.room === room).map((slot) => (
            <div key={slot.key} className={styles.guestRow} data-guest={slot.key} data-guest-type={slot.type} data-lead={lead === slot.key || undefined}>
              <div className={styles.guestHead}>
                <p className={styles.guestLabel}>
                  <span className={styles.guestBadge} data-type={slot.type}>{slot.type === "adult" ? t("Adult", "بالغ") : t("Child", "طفل")}</span>
                  <span>{slot.type === "adult" ? t(`Adult ${slot.number}`, `بالغ ${slot.number}`) : t(`Child ${slot.number}`, `طفل ${slot.number}`)}{slot.age !== undefined && <> · {t(`Age ${slot.age}`, `العمر ${slot.age}`)}</>}</span>
                </p>
                {slot.type === "adult" && (
                  <label className={styles.leadChoice}>
                    <input type="radio" name={`${id}-lead`} checked={lead === slot.key} onChange={() => setLead(slot.key)} />
                    {lead === slot.key && <Icon name="check" aria-hidden="true" />}
                    <span>{t("Lead guest", "الضيف الرئيسي")}</span>
                  </label>
                )}
              </div>
              <div className={styles.guestFields}>
                {(["first", "last"] as const).map((part) => (
                  <label key={part} className={styles.guestField}>
                    <span>{part === "first" ? t("First name", "الاسم الأول") : t("Last name", "اسم العائلة")}{required}</span>
                    <input id={`${id}-${slot.key}-${part}`} className="input" autoComplete="off" maxLength={NAME_MAX} value={names[slot.key]?.[part] ?? ""}
                      aria-invalid={!!errors[slot.key]?.[part]} aria-describedby={errors[slot.key]?.[part] ? `${id}-${slot.key}-${part}-error` : undefined}
                      onChange={(event) => {
                        const value = event.target.value;
                        setNames((current) => ({ ...current, [slot.key]: { first: current[slot.key]?.first ?? "", last: current[slot.key]?.last ?? "", [part]: value } }));
                        setErrors((current) => ({ ...current, [slot.key]: { ...current[slot.key], [part]: undefined } }));
                      }} />
                    {errors[slot.key]?.[part] && <span id={`${id}-${slot.key}-${part}-error`} className="field-error" role="alert">{errors[slot.key]![part]}</span>}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
      ))}
      <SpecialRequestsField value={requests} onChange={(next) => { setRequests(next); setRequestsErrors([]); }} errors={requestsErrors} disabled={busy} textareaId={`${id}-requests`} />
      <p className={styles.requiredNote}><span aria-hidden="true">*</span> {t("Required", "مطلوب")}</p>
      <fieldset className={cls.methods} disabled={busy} data-payment-methods>
        <legend>{t("Payment method", "طريقة الدفع")} <bdi dir="ltr" data-offline-total>{total}</bdi></legend>
        <label className={cls.method} data-payment-method="wallet">
          <input type="radio" name={`${id}-method`} checked={chosen === "pay_now"} onChange={() => setMethod("pay_now")} />
          <span className={cls.methodText}>{t("Wallet", "المحفظة")}<small>{t("The total is held in your company wallet now and charged only when Royal confirms.", "يُحجز الإجمالي في محفظة شركتك الآن ولا يُخصم إلا عند تأكيد رويال.")}</small></span>
        </label>
        {bank !== "unavailable" && (
          <label className={cls.method} data-payment-method="bank_transfer">
            <input type="radio" name={`${id}-method`} checked={chosen === "bank_transfer"} disabled={bank !== "ready"} onChange={() => setMethod("bank_transfer")} />
            <span className={cls.methodText}>{t("Bank Transfer", "تحويل بنكي")}<small>{bank === "ready" ? t("You transfer the total in USD and upload the receipt. Royal's finance team verifies it, then Royal confirms the booking.", "تحوّل الإجمالي بالدولار وترفع الإيصال. يتحقق الفريق المالي في رويال منه ثم تؤكد رويال الحجز.") : t("Checking whether bank transfer is available…", "جارٍ التحقق من توفر التحويل البنكي…")}</small></span>
          </label>
        )}
      </fieldset>
      <p className={styles.note} data-hold-note>{chosen === "bank_transfer"
        ? t("Submitting creates the booking request. Nothing is held or charged until your transfer is verified; Royal then confirms the booking by hand.", "عند الإرسال يُنشأ طلب الحجز. لا يُحجز ولا يُخصم شيء حتى يتم التحقق من تحويلك، ثم تؤكد رويال الحجز يدويًا.")
        : t("Submitting holds the booking amount from your company wallet. It isn't charged until Royal confirms the booking.", "عند الإرسال يُحجز مبلغ الحجز من محفظة شركتك، ولا يُخصم حتى تؤكد رويال الحجز.")}</p>
      {children}
      <div className={styles.stepActions}>
        <button type="button" className="button button--outline" disabled={busy} onClick={onBack}>{t("Back to terms", "العودة إلى الشروط")}</button>
        <button type="submit" className="button button--primary" disabled={busy || blocked}>{busy ? t("Sending request…", "جارٍ إرسال الطلب…") : t("Submit booking request", "إرسال طلب الحجز")}</button>
      </div>
    </form>
  );
}
