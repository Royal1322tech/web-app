/*
 * The photographs behind each Transportation hero, one set per service. A set with a single picture is
 * shown still, without a control. Sources are listed in public/images/transportation/README.md.
 */
export interface HeroSlide { src: string; width: number; height: number; position?: string }
const wide = (src: string): HeroSlide => ({ src, width: 1672, height: 941 });

export const heroSets = {
  landing: [
    { src: "/images/rental/luxury-arrival.webp", width: 1536, height: 1024, position: "center 57%" },
    { src: "/images/rental/hero-open-road.jpg", width: 2200, height: 1467, position: "center 55%" },
    { src: "/images/rental/hero-city-dusk.jpg", width: 2200, height: 1468, position: "center 50%" },
    { src: "/images/rental/hero-sedan-motion.jpg", width: 2200, height: 1467, position: "center 60%" },
  ],
  chauffeur: [
    wide("/images/transportation/heroes/chauffeur-1.webp"),
    wide("/images/transportation/heroes/chauffeur-2.webp"),
    wide("/images/transportation/heroes/chauffeur-3.webp"),
    { src: "/images/transportation/heroes/chauffeur-4.webp", width: 800, height: 536 },
  ],
  bookYourCar: [
    wide("/images/rental/book-your-car-chauffeur-hero.webp"),
    { src: "/images/services/private-chauffeur.jpg", width: 1400, height: 934 },
    { src: "/images/rental/partner/chauffeur.webp", width: 960, height: 720 },
  ],
  airport: [
    wide("/images/home/cinematic/airport-transfers.png"),
    { src: "/images/services/flights.jpg", width: 1400, height: 930 },
  ],
} satisfies Record<string, readonly HeroSlide[]>;
export type HeroSet = keyof typeof heroSets;
