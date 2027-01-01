"use client";

import { ArrowUpRight, LockKeyhole, X, type LucideIcon } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ShareApp } from "./share-app";
import {
  useLayoutEffect,
  useRef,
  type PointerEvent,
  type RefObject,
} from "react";
import type { HubApp } from "./apps";
import styles from "./app-preview.module.css";

export type LabApp = {
  id: "game" | "twin";
  name: string;
  description: string;
  icon: LucideIcon;
  category: string;
  image: HubApp["image"];
  action: string;
};

type Props = {
  app: HubApp | LabApp;
  href: string;
  shared: boolean;
  detail: string;
  cover: RefObject<HTMLDivElement | null>;
  onDismiss: () => void;
};

function motionEnabled() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function bounds(element: HTMLElement) {
  const { x, y, width, height } = element.getBoundingClientRect();
  return {
    transform: "translate(" + x + "px," + y + "px)",
    width: width + "px",
    height: height + "px",
    borderRadius: getComputedStyle(element).borderRadius,
  };
}

// A separate copy of the cover can cross the sheet's rounded, scrollable edge.
// Only the frame changes shape. The illustration keeps its aspect ratio.
function transition(
  dialog: HTMLDialogElement,
  cover: HTMLElement | null,
  opening: boolean,
) {
  const sheet = dialog.querySelector<HTMLElement>("." + styles.sheet)!;
  const scene = dialog.querySelector<HTMLElement>("." + styles.scene)!;
  const flight = dialog.querySelector<HTMLElement>("." + styles.flight)!;
  const veil = dialog.querySelector<HTMLElement>("." + styles.veil)!;
  const start = bounds(scene);
  dialog.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  const offset = sheet.style.translate;
  sheet.style.removeProperty("translate");
  if (!motionEnabled()) return [];
  const duration = opening ? 295 : 210;
  const ease = "cubic-bezier(.22,.72,.26,1)";
  const hidden = { opacity: 0, translate: "0 24px" };
  const visible = { opacity: 1, translate: offset || "0 0" };
  const animations = [
    veil.animate(
      { opacity: opening ? [0, 1] : [1, 0] },
      { duration, easing: "ease", fill: "both" },
    ),
    sheet.animate(opening ? [hidden, visible] : [visible, hidden], {
      duration: opening ? 200 : 135,
      delay: opening ? 95 : 0,
      easing: ease,
      fill: opening ? "backwards" : "both",
    }),
  ];
  if (cover && !sheet.scrollTop) {
    const rect = cover.getBoundingClientRect();
    if (rect.top < innerHeight && rect.bottom > 0) {
      const thumb = bounds(cover);
      animations.push(
        flight.animate(opening ? [thumb, start] : [start, thumb], {
          duration,
          easing: ease,
        }),
        flight.animate(
          opening
            ? [{ opacity: 1 }, { opacity: 1, offset: 0.87 }, { opacity: 0 }]
            : [{ opacity: 1 }, { opacity: 1, offset: 0.83 }, { opacity: 0 }],
          { duration },
        ),
      );
    }
  }
  return animations;
}

export function AppPreview({
  app,
  href,
  shared,
  detail,
  cover,
  onDismiss,
}: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const gesture = useRef<{ id: number; top: number } | null>(null);
  const Icon = app.icon;
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    transition(node, cover.current, true);
    return () => {
      node.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      node.close();
    };
  }, [cover]);

  async function dismiss() {
    const node = dialog.current;
    if (!node || closing.current) return;
    closing.current = true;
    const animations = transition(node, cover.current, false);
    await Promise.allSettled(animations.map((a) => a.finished));
    if (node.open) {
      node.close();
      onDismiss();
      if (shared) router.replace("/", { scroll: false });
    }
  }

  function beginDrag(event: PointerEvent<HTMLElement>) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      closing.current ||
      !matchMedia("(max-width: 580px)").matches
    )
      return;
    const sheet = event.currentTarget.parentElement!;
    if (sheet.scrollTop) return;
    gesture.current = { id: event.pointerId, top: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function drag(event: PointerEvent<HTMLElement>) {
    const from = gesture.current;
    if (from?.id !== event.pointerId || !motionEnabled()) return;
    const sheet = event.currentTarget.parentElement!;
    sheet.getAnimations().forEach((a) => a.cancel());
    sheet.style.translate = "0 " + Math.max(0, event.clientY - from.top) + "px";
  }
  function finishDrag(event: PointerEvent<HTMLElement>) {
    const from = gesture.current;
    if (from?.id !== event.pointerId) return;
    gesture.current = null;
    if (event.type === "pointerup" && event.clientY - from.top > 72) {
      void dismiss();
      return;
    }
    const sheet = event.currentTarget.parentElement!;
    const translate = sheet.style.translate;
    sheet.style.removeProperty("translate");
    if (translate && motionEnabled())
      sheet.animate(
        { translate: [translate, "0 0"] },
        { duration: 160, easing: "ease-out" },
      );
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={app.id + "-title"}
      aria-describedby={app.id + "-description"}
      onCancel={(event) => {
        event.preventDefault();
        void dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) void dismiss();
      }}
    >
      <div className={styles.veil} aria-hidden="true" />
      <div className={styles.sheet}>
        <figure
          className={styles.scene}
          onPointerDown={beginDrag}
          onPointerMove={drag}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
        >
          <Image
            src={app.image}
            alt=""
            draggable={false}
            unoptimized
            loading="eager"
          />
        </figure>
        <button
          className={styles.dismiss}
          type="button"
          aria-label="Close preview"
          onClick={dismiss}
        >
          <X aria-hidden="true" size={21} />
        </button>
        <div className={styles.details}>
          <div className={styles.context}>
            <span className={styles.type}>
              <Icon size={17} aria-hidden="true" />
              {app.category}
            </span>
            <i aria-hidden="true" />
            <span className={styles.access}>
              {(app.id === "plants" ||
                app.id === "malatelier" ||
                app.id === "game") && (
                <LockKeyhole size={13} aria-hidden="true" />
              )}
              {detail}
            </span>
          </div>
          <h2 id={app.id + "-title"}>{app.name}</h2>
          <p id={app.id + "-description"}>{app.description}</p>
          <div className={styles.actions}>
            <a className={styles.enter} href={href}>
              {"action" in app ? app.action : "Open App"}{" "}
              <ArrowUpRight size={20} aria-hidden="true" />
            </a>
            {!("action" in app) && <ShareApp app={app} />}
          </div>
        </div>
      </div>
      <div
        className={styles.flight}
        aria-hidden="true"
        style={{ backgroundImage: "url(" + app.image.src + ")" }}
      />
    </dialog>
  );
}
