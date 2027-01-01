"use client";

import Image from "next/image";
import { ArrowUpRight, LockKeyhole } from "lucide-react";
import { useRef, useState } from "react";
import { apps, appDestination, type HubApp } from "./apps";
import { AppPreview } from "./app-preview";
import styles from "./hub.module.css";

export function AppGallery({
  owner,
  previewPlants,
  previewMalatelier = false,
}: {
  owner: boolean;
  previewPlants: boolean;
  previewMalatelier?: boolean;
}) {
  return (
    <ul className={styles.apps}>
      {apps.map((app) => (
        <li key={app.id} data-app={app.id}>
          <AppCard
            app={app}
            owner={owner}
            shared={
              (previewPlants && app.id === "plants") ||
              (previewMalatelier && app.id === "malatelier")
            }
          />
        </li>
      ))}
    </ul>
  );
}

function AppCard({
  app,
  owner,
  shared,
}: {
  app: HubApp;
  owner: boolean;
  shared: boolean;
}) {
  const [preview, setPreview] = useState(false);
  const cover = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { id, name, category, image, icon: Icon } = app;
  const href = appDestination(app, owner);
  return (
    <>
      <div className={styles.card}>
        <div ref={cover} className={styles.art}>
          <Image src={image} alt="" unoptimized />
        </div>
        <div className={styles.caption}>
          <h3 id={id}>
            <button
              type="button"
              ref={trigger}
              className={styles.discover}
              aria-haspopup="dialog"
              aria-describedby={id + "-category"}
              onClick={() => setPreview(true)}
            >
              {name}
            </button>
          </h3>
          <span className={styles.category} id={id + "-category"}>
            <Icon size={16} aria-hidden="true" />
            {category}
            {(id === "plants" || id === "malatelier") && (
              <>
                <LockKeyhole size={13} aria-hidden="true" />
                <span className="sr-only">Private workspace</span>
              </>
            )}
          </span>
          <a
            className={styles.quick}
            href={href}
            title={"Open " + name + " directly"}
            aria-label={name}
            aria-describedby={id + "-category"}
          >
            <ArrowUpRight size={20} strokeWidth={1.7} aria-hidden="true" />
          </a>
        </div>
      </div>
      {(preview || shared) && (
        <AppPreview
          app={app}
          href={href}
          shared={shared}
          detail={owner && id === "portfolio" ? "My workspace" : app.detail}
          cover={cover}
          onDismiss={() => {
            setPreview(false);
            trigger.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}
