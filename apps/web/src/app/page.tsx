import Image from "next/image";
import localFont from "next/font/local";
import {
  ArrowUpRight,
  CarFront,
  ChartNoAxesCombined,
  Factory,
  Leaf,
  LockKeyhole,
} from "lucide-react";
import { Account } from "@/components/app/account";
import { ThemeSelector } from "@/components/app/theme-selector";
import { LandingBookmark } from "./landing-bookmark";
import skyline from "./hub/city.webp";
import coast from "./hub/coast.webp";
import factory from "./hub/factory.webp";
import greenhouse from "./hub/greenhouse.webp";
import observatory from "./hub/observatory.webp";
import { ViewSelector } from "./hub/view-selector";
import styles from "./hub/hub.module.css";

const dmSans = localFont({
  src: "./hub/fonts/dm-sans.woff2",
  weight: "100 1000",
});
const instrumentSerif = localFont({
  src: "./hub/fonts/instrument-serif-italic.woff2",
  weight: "400",
  style: "italic",
  adjustFontFallback: "Times New Roman",
});

export const metadata = {
  title: "Personal Universe · App Hub",
  description:
    "Explore Portfolio Research, LF Detail, Lean or Leave and Blattwerk.",
};

const apps = [
  {
    id: "portfolio",
    name: "Portfolio Research",
    category: "Investing",
    icon: ChartNoAxesCombined,
    image: skyline,
  },
  {
    id: "lf-detail",
    name: "LF Detail",
    category: "Car detailing",
    icon: CarFront,
    image: coast,
  },
  {
    id: "lean-or-leave",
    name: "Lean or Leave",
    category: "Factory simulation",
    icon: Factory,
    image: factory,
  },
  {
    id: "plants",
    name: "Blattwerk",
    category: "Plant care",
    icon: Leaf,
    image: greenhouse,
  },
] as const;

export default function AppHub() {
  return (
    <div className={`${styles.hub} ${dmSans.className}`}>
      <LandingBookmark />
      <header className={styles.sky}>
        <Image
          src={observatory}
          className={styles.panorama}
          alt=""
          preload
          unoptimized
        />
        <div className={styles.frame}>
          <div className={styles.top}>
            <div className={styles.brand}>
              <svg
                width="40"
                height="40"
                viewBox="0 0 40 40"
                fill="none"
                aria-hidden="true"
              >
                <ellipse
                  cx="20"
                  cy="20"
                  rx="20"
                  ry="8.5"
                  transform="rotate(-32 20 20)"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M20 3C21.7 15.8 23.7 18 35 20 23.7 22 21.7 24.2 20 37 18.3 24.2 16.3 22 5 20 16.3 18 18.3 15.8 20 3Z"
                  fill="currentColor"
                />
                <circle cx="32.5" cy="6.5" r="2" fill="#ffcf9f" />
              </svg>
              App Hub
            </div>
            <div className={styles.account}>
              <ThemeSelector />
              <Account />
            </div>
          </div>
          <h1 className={styles.title}>
            Personal <em className={instrumentSerif.className}>Universe</em>
          </h1>
        </div>
      </header>
      <main className={`${styles.frame} ${styles.shelf}`}>
        <div className={styles.toolbar}>
          <h2>
            Your apps <span aria-hidden="true">{apps.length}</span>
          </h2>
          <ViewSelector />
        </div>
        <ul className={styles.apps}>
          {apps.map(({ id, name, category, image, icon: Icon }) => (
            <li key={id}>
              {/* The Portfolio landing page is a static document served through the proxy. */}
              <a
                href={`/${id}`}
                aria-labelledby={id}
                aria-describedby={`${id}-category`}
                className={styles.card}
              >
                <div className={styles.art}>
                  <Image src={image} alt="" unoptimized />
                </div>
                <div className={styles.caption}>
                  <h3 id={id}>{name}</h3>
                  <span className={styles.category} id={`${id}-category`}>
                    <Icon size={16} aria-hidden="true" />
                    {category}
                    {id === "plants" && (
                      <>
                        <LockKeyhole size={13} aria-hidden="true" />
                        <span className="sr-only">Private workspace</span>
                      </>
                    )}
                  </span>
                  <ArrowUpRight
                    className={styles.arrow}
                    size={21}
                    strokeWidth={1.7}
                    aria-hidden="true"
                  />
                </div>
              </a>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
