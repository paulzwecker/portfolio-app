import { CarFront, ChartNoAxesCombined, Factory, Leaf } from "lucide-react";
import skyline from "./city.webp";
import coast from "./coast.webp";
import factory from "./factory.webp";
import greenhouse from "./greenhouse.webp";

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
    name: "Lean or Leave",
    category: "Simulation",
    detail: "21 shifts",
    icon: Factory,
    image: factory,
    description:
      "Two lines, three orders, seven days. Can you deliver on time and save the factory from becoming a padel court?",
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
] as const;

export type HubApp = (typeof apps)[number];

export function appDestination(app: HubApp, owner: boolean) {
  if (app.id === "portfolio")
    return owner ? "/portfolio/overview" : "/portfolio/visitor";
  return "/" + app.id;
}
