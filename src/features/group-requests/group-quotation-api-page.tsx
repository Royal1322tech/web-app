import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { useB2BSession, b2bSession } from "@/features/auth/b2b-session";
import { useLocale } from "@/features/localization/locale-provider";
import { ApiError } from "@/lib/api/client";
import { GroupQuotationWizard } from "./group-quotation-wizard";
import { GroupRequestSaved } from "./group-request-status";
import { classifyGroupError, createGroupQuotation, groupFailureText, groupFieldNames, groupQuotationFormSchema, type CreatedGroupQuotation } from "./group-quotations-api";
import type { GroupFormValues } from "./group-request-types";
import styles from "@/features/enquiries/enquiry.module.css";

/** No shared request cache: list mounts always read the server, including after a successful POST. */
export function GroupQuotationApiPage() {
  const session = useB2BSession();
  const identity = session.status === "active" ? session.identity : undefined;
  // Remount all form/result state when the authenticated user or company changes.
  return <GroupQuotationForm key={`${identity?.company.id}:${identity?.user.id}`} />;
}
function GroupQuotationForm() {
  const { t } = useLocale();
  const session = useB2BSession();
  const identity = session.status === "active" ? session.identity : undefined;
  const [created, setCreated] = useState<CreatedGroupQuotation>();
  const [failure, setFailure] = useState<string>();
  const [uncertain, setUncertain] = useState(false);
  const submitting = useRef(false);
  const form = useForm<GroupFormValues>({
    resolver: zodResolver(groupQuotationFormSchema(t)),
    defaultValues: {
      name: identity?.user.name ?? "", email: identity?.user.email ?? "",
      agency: identity?.company.displayName || identity?.company.legalName || identity?.company.name || "",
      subject: t("Group quotation request", "طلب عرض سعر للمجموعات"), message: "", destination: "", start: "", end: "",
      passengers: "", rooms: "0", service: "both", phone: "", phoneCountry: "",
    },
  });
  const submit = async (): Promise<0 | 1 | undefined> => {
    if (submitting.current || uncertain || created) return;
    const token = b2bSession.token();
    if (!token) { setFailure(t(...groupFailureText.signed_out)); return; }
    submitting.current = true;
    setFailure(undefined);
    try {
      const result = await createGroupQuotation(form.getValues(), token);
      if (b2bSession.token() === token) { setCreated(result); window.scrollTo(0, 0); }
    } catch (error) {
      if (b2bSession.token() !== token) return;
      const kind = classifyGroupError(error);
      setFailure(t(...groupFailureText[kind]));
      if (error instanceof ApiError && error.kind === "validation") {
        let firstStep: 0 | 1 | undefined;
        for (const [backend, frontend] of Object.entries(groupFieldNames)) {
          if (!error.fieldErrors[backend]?.length) continue;
          // Central client deliberately does not render arbitrary backend wording.
          form.setError(frontend, { type: "server", message: t("This value wasn't accepted. Check it and try again.", "لم تُقبل هذه القيمة. تحقق منها وحاول مرة أخرى.") });
          const step = ["destination", "start", "end", "passengers", "rooms", "service"].includes(frontend) ? 0 : 1;
          firstStep = firstStep === 0 ? 0 : step;
        }
        return firstStep;
      }
      // A transport/5xx/malformed-success failure may have occurred AFTER the request was created.
      // Keep the entered values, block another POST, and ask the user to check the authoritative list.
      if (!(error instanceof ApiError) || ![401, 403, 404, 422, 429].includes(error.status ?? 0)) setUncertain(true);
    } finally { submitting.current = false; }
  };
  const title = t("Group quotation", "عرض سعر للمجموعات");
  return <CatalogShell title={title}>
    <title>{`${title} | Royal Vacation`}</title>
    <section className={styles.page}>
      <p className={styles.eyebrow}>{t("ROYAL VACATION · AGENCY ENQUIRIES", "رويال فاكيشن · استفسارات الوكالات")}</p>
      <h1>{title}</h1>
      <p className={styles.intro}>{t("Bring your group’s travel requirements together in one clear request.", "اجمع متطلبات سفر مجموعتك في طلب واحد واضح.")}</p>
      {created ? <GroupRequestSaved reference={created.request_no} id={created.id} /> : <>
        {failure && <div className="wizard-notice" role="alert"><div>
          <p>{failure}</p>
          {uncertain && <p>{t("Submission could not be confirmed. Check My Group Requests before starting another request, or contact support to avoid duplicates.", "تعذر تأكيد الإرسال. تحقق من طلبات مجموعاتي قبل بدء طلب آخر، أو تواصل مع الدعم لتجنب التكرار.")}</p>}
          <Link to="/group-requests">{t("View My Requests", "عرض طلباتي")}</Link>{" · "}<Link to="/contact">{t("Contact Support", "تواصل مع الدعم")}</Link>
        </div></div>}
        <GroupQuotationWizard api form={form} preview={false} onPreviewChange={() => undefined} onSave={submit} submissionBlocked={uncertain} />
      </>}
    </section>
  </CatalogShell>;
}
