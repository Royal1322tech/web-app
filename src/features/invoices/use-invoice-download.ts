import { useEffect, useRef, useState } from "react";
import { b2bSession } from "@/features/auth/b2b-session";
import { classifyInvoiceError, fetchInvoicePdf, invoiceFileName, saveBlob, type InvoiceFailure } from "./b2b-invoice";
import { downloadFailureText } from "./invoice-labels";

type Message = { tone: "success" | "error"; text: [string, string] };

/** One PDF download at a time; leaving the page (or changing booking) cancels it and saves nothing. */
export function useInvoiceDownload(bookingId: string) {
  const [result, setResult] = useState<{ id: string; busy: boolean; message: Message | null }>({ id: bookingId, busy: false, message: null });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, [bookingId]);

  async function start(invoiceNo: string) {
    if (controller.current) return;
    const token = b2bSession.token();
    const fail = (failure: InvoiceFailure) => setResult({ id: bookingId, busy: false, message: { tone: "error", text: downloadFailureText[failure] } });
    if (!token) { fail("signed_out"); return; }
    const local = new AbortController();
    controller.current = local;
    setResult({ id: bookingId, busy: true, message: null });
    try {
      const blob = await fetchInvoicePdf(bookingId, { token, signal: local.signal });
      if (local.signal.aborted) return;
      saveBlob(blob, invoiceFileName(invoiceNo));
      setResult({ id: bookingId, busy: false, message: { tone: "success", text: ["The invoice PDF was downloaded.", "تم تنزيل ملف PDF للفاتورة."] } });
    } catch (error) {
      if (!local.signal.aborted) fail(classifyInvoiceError(error));
    } finally {
      if (controller.current === local) controller.current = null;
    }
  }

  const current = result.id === bookingId;
  return { start, busy: current && result.busy, message: current ? result.message : null };
}
