const flags = import.meta.glob<string>("../../../node_modules/flag-icons/flags/4x3/*.svg", { eager: true, query: "?url", import: "default" });

/** A country's flag (ISO 3166 code, any case). Decorative: the country is always named in text beside it. */
export function CountryFlag({ code, className }: { code: string; className?: string }) {
  const key = code === "AC" ? "sh-ac" : code === "TA" ? "sh-ta" : code.toLowerCase();
  const src = flags[`../../../node_modules/flag-icons/flags/4x3/${key}.svg`];
  if (!src) return null;
  return <img className={className} src={src} alt="" width="22" height="16" loading="lazy" decoding="async" aria-hidden="true" />;
}
