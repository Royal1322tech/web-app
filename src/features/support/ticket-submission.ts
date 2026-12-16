import { b2bSession } from "@/features/auth/b2b-session";
import type { NewTicketBody, Ticket } from "./b2b-support";

/*
 * Ticket submissions whose outcome isn't known yet. The key, fields and file bytes stay in memory
 * only, so a retry is identical and can't create a second ticket. A reload loses them; the marker in
 * sessionStorage (user and booking IDs, no ticket content) then makes the form say so instead of
 * quietly starting over.
 */
export interface PendingTicket {
  key: string;
  body: NewTicketBody;
  file: File | null;
  /** The chosen file that `file` copied, to tell whether the selection changed. */
  source: File | null;
  /** True once a request may have reached the server without a clear answer. */
  uncertain: boolean;
  /** The request on its way, so a page opened again mid-send follows it instead of sending twice. */
  request?: Promise<Ticket>;
}

export const pendingTickets = new Map<string, PendingTicket>();
b2bSession.subscribe(() => { if (b2bSession.getSnapshot().status === "signed-out") pendingTickets.clear(); });

const marker = (scope: string) => `royal-vacation.ticket-unresolved.v1:${scope}`;
export function markTicket(scope: string, unresolved: boolean) {
  try {
    if (unresolved) sessionStorage.setItem(marker(scope), "1");
    else sessionStorage.removeItem(marker(scope));
  } catch {
    // Storage blocked: the in-memory submission still protects this page.
  }
}
export function ticketWasInterrupted(scope: string): boolean {
  try {
    return !pendingTickets.has(scope) && sessionStorage.getItem(marker(scope)) === "1";
  } catch {
    return false;
  }
}
