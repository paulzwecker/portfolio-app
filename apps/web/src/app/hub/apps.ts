import {
  CarFront,
  ChartNoAxesCombined,
  Factory,
  Leaf,
  Palette,
} from "lucide-react";
import skyline from "./city.webp";
import coast from "./coast.webp";
import factory from "./factory.webp";
import greenhouse from "./greenhouse.webp";
import malatelier from "./malatelier.webp";

export const apps = [
  {
    id: "portfolio",
    name: "Portfolio Research",
    category: "Investing",
    detail: "Visitor view",
    icon: ChartNoAxesCombined,
    image: skyline,
    description:
      "Explore the portfolio, read each investment case and see which assumptions drive fair value.",
  },
  {
    id: "lf-detail",
    name: "LF Detail",
    category: "Car detailing",
    detail: "Karlsruhe",
    icon: CarFront,
    image: coast,
    description:
      "Follow a Porsche 911 through the studio. Compare treatments and prepare an enquiry for your own car.",
  },
  {
    id: "lean-or-leave",
    name: "Lean Lab",
    category: "Manufacturing",
    detail: "2 apps",
    icon: Factory,
    image: factory,
    description:
      "Save a factory in Lean or Leave or build a digital twin to test production decisions in Factory Twin.",
  },
  {
    id: "plants",
    name: "Blattwerk",
    category: "Plant care",
    detail: "Owner only",
    icon: Leaf,
    image: greenhouse,
    description:
      "See which plants need water or fertilizer today. Track their growth with a photo journal.",
  },
  {
    id: "malatelier",
    name: "Malatelier",
    category: "Creative studio",
    detail: "Owner only",
    icon: Palette,
    image: malatelier,
    description:
      "Trace your own photos or colorful acrylic still lifes with your phone camera. Paint directly on your canvas.",
  },
] as const;

export type HubApp = (typeof apps)[number];

export function appDestination(app: HubApp, owner: boolean) {
  if (app.id === "portfolio")
    return owner ? "/portfolio/overview" : "/portfolio/visitor";
  return app.id === "lean-or-leave" ? "/lean-lab" : "/" + app.id;
}
