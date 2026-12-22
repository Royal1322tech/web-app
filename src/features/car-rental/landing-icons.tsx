import type { SVGProps } from "react";

/* Icons of the Transportation landing extras, drawn to match the reference: a rounded outline in the brand
   gold ink with a soft gold fill. They take their colour from `color` (currentColor), so the page decides. */
const base = (props: SVGProps<SVGSVGElement>) => ({ viewBox: "0 0 32 32", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, focusable: false, ...props });
const SOFT = "currentColor";

export const CarIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...base(props)}>
    <path d="M7.5 13.5 9.4 8.6A2.5 2.5 0 0 1 11.7 7h8.6a2.5 2.5 0 0 1 2.3 1.6l1.9 4.9" />
    <path d="M5 14h22a1.5 1.5 0 0 1 1.5 1.5V22a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 22v-6.5A1.5 1.5 0 0 1 5 14Z" fill={SOFT} fillOpacity=".16" />
    <path d="M6.5 23.5V26M25.5 23.5V26" />
    <circle cx="9" cy="18.5" r="1.3" fill={SOFT} stroke="none" /><circle cx="23" cy="18.5" r="1.3" fill={SOFT} stroke="none" />
    <path d="M13 18.5h6" />
  </svg>
);
export const AwardIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...base(props)}>
    <path d="m11.5 20-2.6 7 5.1-2.2 2 3.7 2.2-3.7 5.1 2.2-2.6-7" />
    <circle cx="16" cy="12.5" r="8" fill={SOFT} fillOpacity=".16" />
    <path d="m16 8.4 1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4Z" />
  </svg>
);
export const ClockIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...base(props)}>
    <circle cx="16" cy="16" r="11.5" fill={SOFT} fillOpacity=".16" />
    <path d="M16 9.5V16l4.3 2.6" />
  </svg>
);
export const HeadsetIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...base(props)}>
    <path d="M5.5 18v-2.5a10.5 10.5 0 0 1 21 0V18" />
    <rect x="3.8" y="17" width="5.4" height="8" rx="2.4" fill={SOFT} fillOpacity=".16" />
    <rect x="22.8" y="17" width="5.4" height="8" rx="2.4" fill={SOFT} fillOpacity=".16" />
    <path d="M25.5 25.2c0 2-2 3-5 3h-3" />
    <circle cx="16" cy="28.2" r="1.1" fill={SOFT} stroke="none" />
  </svg>
);
export const GridIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...base(props)}>
    <rect x="5" y="5" width="9" height="9" rx="2.6" fill={SOFT} fillOpacity=".16" /><rect x="18" y="5" width="9" height="9" rx="2.6" />
    <rect x="5" y="18" width="9" height="9" rx="2.6" /><rect x="18" y="18" width="9" height="9" rx="2.6" fill={SOFT} fillOpacity=".16" />
  </svg>
);
export const CalendarIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...base(props)}>
    <rect x="4.5" y="6.5" width="23" height="21" rx="4" fill={SOFT} fillOpacity=".16" />
    <path d="M11 4v5M21 4v5M4.5 13h23" />
    <circle cx="11" cy="18" r="1.2" fill={SOFT} stroke="none" /><circle cx="16" cy="18" r="1.2" fill={SOFT} stroke="none" /><circle cx="21" cy="18" r="1.2" fill={SOFT} stroke="none" />
    <circle cx="11" cy="23" r="1.2" fill={SOFT} stroke="none" /><circle cx="16" cy="23" r="1.2" fill={SOFT} stroke="none" />
  </svg>
);
export const CheckIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...base({ strokeWidth: 3, ...props })}><path d="m8 16.8 5.6 5.6L24.5 10.5" /></svg>
);
export const ArrowIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...base({ strokeWidth: 2.4, ...props })}><path d="M6 16h20M18.5 8l8 8-8 8" /></svg>
);
