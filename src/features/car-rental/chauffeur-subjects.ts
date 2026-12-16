/** Contact-page subjects that open the Transportation enquiry instead of the general contact form. */
export const chauffeurSubjects = ["airport-transfers", "car-with-driver", "private-chauffeur", "vip-transport"];

export function isTransportEnquiry(pathname: string, search: string) {
  const params = new URLSearchParams(search);
  return pathname.replace(/\/$/, "") === "/contact" && chauffeurSubjects.includes(params.get("subject") ?? "");
}
