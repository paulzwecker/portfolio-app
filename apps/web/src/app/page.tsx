import Image from "next/image";
import localFont from "next/font/local";
import { auth } from "@clerk/nextjs/server";
import {
  linkPreview,
  plantPreview,
  malatelierPreview,
} from "@/lib/app-metadata";
import { identity, workspaceRole } from "@/lib/identity";
import { Account } from "@/components/app/account";
import { ThemeSelector } from "@/components/app/theme-selector";
import { LandingBookmark } from "./landing-bookmark";
import { AppGallery } from "./hub/app-gallery";
import { apps } from "./hub/apps";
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

type Props = { searchParams: Promise<{ app?: string | string[] }> };

const hubPreview = linkPreview(
  "hub",
  "Personal Universe · App Hub",
  "Explore Portfolio Research, visit the LF Detail studio, explore Lean Lab or meet Blattwerk, a journal for your plants.",
);

export async function generateMetadata({ searchParams }: Props) {
  const app = (await searchParams).app;
  return app === "blattwerk"
    ? plantPreview
    : app === "malatelier"
      ? malatelierPreview
      : hubPreview;
}

export default async function AppHub({ searchParams }: Props) {
  const previewPlants = (await searchParams).app === "blattwerk";
  const previewMalatelier = (await searchParams).app === "malatelier";
  const config = identity();
  const owner =
    config.mode === "clerk" &&
    workspaceRole(config, await auth({ acceptsToken: "session_token" })) ===
      "owner";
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
        <AppGallery
          owner={owner}
          previewPlants={previewPlants}
          previewMalatelier={previewMalatelier}
        />
      </main>
    </div>
  );
}
