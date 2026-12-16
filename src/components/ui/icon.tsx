import type { SVGProps } from "react";

const paths = {
  whatsapp: "M21 11.5a9 9 0 0 1-13.4 7.8L3 21l1.7-4.6A9 9 0 1 1 21 11.5ZM8 7l2 3-1 1q1.5 3 4 3l1-1 3 1c0 3-3 3-5 2-4-2-6-6-4-9Z",
  arrowUpRight: "M6 18 18 6M6 6h12v12",
  arrowRight: "M4 12h16m-6-6 6 6-6 6",
  priceDown: "M3 7l6 6 4-4 8 9M14 18h7v-7",
  calendar: "M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16",
  heart:
    "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z",
  pool: "M3 18q3-3 6 0t6 0t6 0M3 22q3-3 6 0t6 0t6 0M7 15V4a2 2 0 0 1 4 0m4 13V4a2 2 0 0 1 4 0M7 7h8m-8 5h8",
  gym: "m3 8 5-5m8 18 5-5M2 11l9-9m2 20 9-9M7 7l10 10",
  food: "M4 3v6a3 3 0 0 0 6 0V3M7 3v18M20 3c-5 2-5 9 0 9m0-9v18",
  spa: "M12 21C1 19 2 10 2 10s6 0 10 7m0 4c11-2 10-11 10-11s-6 0-10 7m0 4C4 13 12 3 12 3s8 10 0 18",
  nonSmoking: "M3 14h14v4H3Zm17 0v4m3-4v4M3 3l18 18M15 3c-3 3 4 3 1 7",
  size: "M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M3 3l6 6m6 6 6 6M21 3l-6 6M9 15l-6 6",
  search: "m21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  car: "m3 10 2-6h14l2 6M3 10h18v8H3Zm2 8v3m14-3v3M6 14h2m8 0h2",
  bed: "M3 5v16m0-4h18v4M3 9h7v8m0-6h8a3 3 0 0 1 3 3v3M6 7h1",
  bell: "M6 8a6 6 0 0 1 12 0v6l3 3H3l3-3Zm4 13h4",
  cart: "M2 3h3l3 13h11l3-9H6m3 13h.01M18 20h.01",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "m6 6 12 12M18 6 6 18",
  star: "m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
  shield: "m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6Zm-5 9 4 4 6-6",
  buildingFilled:
    "M4 21V7h5V3h11v18h-6v-5h-3v5Zm7-16v2h2V5Zm4 0v2h2V5Zm-4 4v2h2V9Zm4 0v2h2V9ZM6 9v2h1V9Zm0 4v2h1v-2Zm0 4v2h1v-2Z",
  personFilled:
    "M12 2c-4 0-5 3-5 6 0 3 1 5 3 6v2c-5 1-8 3-8 5v1h20v-1c0-2-3-4-8-5v-2c2-1 3-3 3-6 0-3-1-6-5-6Z",
  upload:
    "M7 17H6a4 4 0 0 1-1-8 7 7 0 0 1 14-1 5 5 0 0 1-1 9h-1m-5 4V10m-4 4 4-4 4 4",
  document: "M14 3H5v18h14V8Zm0 0v5h5M8 12h8m-8 4h6",
  building:
    "M4 21V7h7v14M11 3h8v18M2 21h20M7 10v1m0 3v1m0 3v1m8-12v1m0 3v1m0 3v1m0 3v1",
  userOutline: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  wallet: "M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4",
  user: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m10-5v6m-3-3h6",
  globe:
    "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18",
  pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  people:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m8-7a4 4 0 0 1 0 8m5 9v-2a4 4 0 0 0-3-4",
  id: "M3 5h18v14H3ZM7 9h3v3H7Zm-1 7h5m3-7h4m-4 4h4",
  mail: "M3 5h18v14H3Zm0 1 9 7 9-7",
  phone:
    "M5 3h4l2 5-3 2a15 15 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2Z",
  eye: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  eyeOff:
    "m3 3 18 18M10 5h2c7 0 10 7 10 7a18 18 0 0 1-3 4M6 6a18 18 0 0 0-4 6s3 7 10 7c2 0 4-1 5-2M10 10a3 3 0 0 0 4 4",
  back: "m14 6-6 6 6 6",
  printer: "M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z",
  chevron: "m6 9 6 6 6-6",
  chevronEnd: "m9 6 6 6-6 6",
  home: "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z",
  language: "M4 5h8M8 3v2m2.5 0c-1 4-3.5 7-6.5 8.5M6 9c1.2 2 3 3.5 5 4.5M13 21l4-9 4 9m-6.5-3h5",
  info: "M12 16v-4m0-4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  check: "m5 12 4 4L19 6",
  signOut: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9",
  play: "M8 5.5v13l10.5-6.5Z",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  pencil: "M4 20h4L19 9l-4-4L4 16Zm9-13 4 4",
  hourglass: "M7 3h10M7 21h10M8 3v4l4 5-4 5v4m8-18v4l-4 5 4 5v4",
  plane: "M21 3 3 10.5l6.5 2.5L12 20Zm-11.5 10L21 3",
  copy: "M9 9h11v11H9ZM5 15H4V4h11v1",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.5V12l3 2",
  moon: "M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  headset: "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H4Zm13 0h3v5h-3Zm3 5a3 3 0 0 1-3 3h-3",
  playFilled: "M8 5.5v13l10.5-6.5Z",
  pauseFilled: "M7 5h3.5v14H7Zm6.5 0H17v14h-3.5Z",
  pause: "M9 5v14m6-14v14",
  tag: "M3 12.6V4a1 1 0 0 1 1-1h8.6l8.7 8.7a1.5 1.5 0 0 1 0 2.1l-6.5 6.5a1.5 1.5 0 0 1-2.1 0ZM8 8h.01",
  percent: "M19 5 5 19M7 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm10 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  send: "M21 3 10 14M21 3l-7 18-4-7-7-4Z",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  wheel: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M3.2 10.5l6.4.8m11.2-.8-6.4.8M12 14.5V21",
  gear: "M10.5 3h3l.5 2.6 1.9.8 2.2-1.5 2.1 2.1-1.5 2.2.8 1.9 2.5.4v3l-2.5.5-.8 1.9 1.5 2.1-2.1 2.1-2.2-1.5-1.9.8-.5 2.6h-3l-.5-2.6-1.9-.8-2.2 1.5-2.1-2.1 1.5-2.1-.8-1.9L2 14.5v-3l2.5-.4.8-1.9-1.5-2.2 2.1-2.1 2.2 1.5 1.9-.8ZM15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  briefcase: "M3 8h18v12H3ZM9 8V5h6v3M3 13h18",
  luggage: "M6 8h12v11H6ZM9 8V4h6v4M9 19v2m6-2v2M10 11.5v4m4-4v4",
  plate: "M3 7h18v10H3ZM7 11h3m3 0h4M7 14h10",
  image: "M3 5h18v14H3Zm0 11 5-5 4 4 3-3 6 6M15.5 9h.01",
  snowflake: "M12 2v20M3.5 7l17 10M20.5 7l-17 10M9 4l3 2 3-2M9 20l3-2 3 2",
  wifi: "M2.5 9a14 14 0 0 1 19 0M6 12.8a9 9 0 0 1 12 0M9.3 16.3a4.2 4.2 0 0 1 5.4 0M12 20h.01",
  tv: "M3 8h18v12H3Zm5-5 4 5 4-5",
  bottle: "M10 2h4v3.5l2 3V22H8V8.5l2-3ZM8 12h8m-8 5h8",
  childSeat: "M12 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8 10h8l1 8H7ZM5 11v10h14V11",
  clipboard: "M9 3h6v4H9ZM9 5H5v16h14V5h-4M8.5 12h7m-7 4h5",
  coins: "M12 9c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3ZM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  armchair: "M6 11V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5M3 12.5a1.8 1.8 0 0 1 3.6 0V15h10.8v-2.5a1.8 1.8 0 0 1 3.6 0V18H3ZM6 18v2.5m12-2.5v2.5",
  usb: "M12 18V3m-2 2.5L12 3l2 2.5M12 15l-5-3V9.5m5 8 5-3V12M8.5 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM15.5 9h3v3h-3ZM14 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  camera: "M3 8h4l2-3h6l2 3h4v12H3Zm12 5.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  fuel: "M5 21V4h9v17M3 21h13M5 10h9M14 8h3l2 2v7a1.5 1.5 0 0 0 3 0V8l-3-3",
  gauge: "M4 18a9 9 0 1 1 16 0M12 14l4-4",
  bulb: "M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.5 10.9V18h7v-4.1A6 6 0 0 0 12 3Z",
} as const;

export type IconName = keyof typeof paths;

export function Icon({
  name,
  ...props
}: SVGProps<SVGSVGElement> & { name: IconName }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill={name.endsWith("Filled") ? "currentColor" : "none"}
      fillRule="evenodd"
      stroke={name.endsWith("Filled") ? "none" : "currentColor"}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d={paths[name]} />
    </svg>
  );
}
