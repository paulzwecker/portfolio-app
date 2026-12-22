import { useCallback, useEffect, useRef, useState } from "react";
import { Play, X } from "lucide-react";
import styles from "./studio.module.css";

// Select one pair for the visit. Resizing must not restart a shot or
// download another rendition. The breakpoint matches the portrait layout.
export function mobileFilms() {
  return {
    forward: "/lf-detail/911-v14-mobile.mp4",
    reverse: "/lf-detail/911-v14-mobile-back.mp4",
  };
}

function tourFilms() {
  return window.matchMedia("(max-width: 740px), (max-aspect-ratio: 9/10)")
    .matches
    ? mobileFilms()
    : {
        forward: "/lf-detail/911-v14.mp4",
        reverse: "/lf-detail/911-v14-back.mp4",
      };
}

const fps = 24;
// Allow for rounded media clocks when testing a seek.
const cueTolerance = 1.5;

// V14 has 365 distinct timeline positions. Each stop is a keyframe in
// both directions. Each still is a separate render at that camera position.
export const shots = [
  { frame: 46, detail: 0 },
  { frame: 86, detail: 0.36 },
  { frame: 134, detail: 0.28 },
  { frame: 195, detail: 0.08, captionFrame: 162 },
  { frame: 277, detail: 0.08, captionFrame: 236 },
  { frame: 364, detail: 0, captionFrame: 316 },
];
const exit = shots.length - 1;
const lastStop = exit - 1;
const finalFrame = shots[exit].frame;

function seek(video: HTMLVideoElement, frame: number) {
  // Seek just inside the frame to avoid rounding into its predecessor.
  const time = (frame + 0.25) / fps;
  if (Math.abs(video.currentTime - time) > 0.0001) video.currentTime = time;
}

function ease(value: number) {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
}

// The crop follows the camera in both directions. Pull back as the rear lid
// and door open and stay wide once the whole car is in profile.
function compose(layer: HTMLElement, frame: number) {
  let i = 1;
  while (i < exit && shots[i].frame < frame) i++;
  const from = shots[i - 1];
  const to = shots[i];
  const progress = (frame - from.frame) / (to.frame - from.frame);
  const detail = from.detail + (to.detail - from.detail) * ease(progress);
  const cue = to.captionFrame;
  const wide =
    cue === undefined
      ? 0
      : ease(
          i === exit || frame <= cue
            ? (frame - from.frame) / (cue - from.frame)
            : (to.frame - frame) / (to.frame - cue),
        );
  layer.style.setProperty("--detail", String(detail * (1 - wide)));
  layer.style.setProperty("--wide", String(wide));
  if (i === exit) return i - 1;
  return (cue === undefined ? progress >= 0.5 : frame >= cue) ? i : i - 1;
}

export function useTour(active: boolean) {
  const story = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const filmRef = useRef<HTMLVideoElement>(null);
  const reverseRef = useRef<HTMLVideoElement>(null);
  const [index, setIndex] = useState(0);
  // A phone can start in compact landscape mode and rotate before its
  // first request. Share the first actual selection with the cinema.
  const selected = useRef<ReturnType<typeof tourFilms> | null>(null);
  const getFilms = useCallback(() => (selected.current ??= tourFilms()), []);

  useEffect(() => {
    if (!active) return;
    const track = story.current!;
    const container = stage.current!;
    const video = filmRef.current!;
    const reverse = reverseRef.current!;
    const layer = video.parentElement!;
    const dialogOpen = () => document.querySelector("dialog[open]");
    const stops = Array.from(
      track.querySelectorAll<HTMLElement>(":scope > span"),
    );
    const photos = container.querySelectorAll<HTMLImageElement>(
      ":scope > article img",
    );
    let still: HTMLElement | null = null;
    const process = document.getElementById("ablauf")!;
    const compact = window.matchMedia("(max-height: 639px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (
      navigator as Navigator & {
        connection?: EventTarget & { saveData?: boolean };
      }
    ).connection;
    let cinematic = false;
    let entering = false;
    let reversing = false;
    let posterTimeout = 0;
    let goal = 0;
    let animation = 0;
    let timeout = 0;

    function stop() {
      if (still) delete still.dataset.still;
      still = null;
      cancelAnimationFrame(animation);
      animation = 0;
      entering = false;
      reversing = false;
      window.clearTimeout(timeout);
      video.pause();
      reverse.pause();
    }

    function showFilm() {
      window.clearTimeout(posterTimeout);
      track.dataset.film = "true";
    }

    function reveal() {
      // A seek may briefly lower readyState. Leave the last painted frame
      // visible, including when a transition ends or changes direction.
      if (!cinematic || video.seeking || video.readyState < 2) return;
      if (!reversing) delete layer.dataset.reverse;
      // A late film must not replace a photo while someone is reading.
      // If the photo failed too, recover with the parked frame.
      const photo = photos[goal];
      if (
        track.dataset.film === "loading" ||
        (!track.dataset.film &&
          !animation &&
          photo?.complete &&
          !photo.naturalWidth)
      )
        showFilm();
    }

    function showInitialFrame() {
      // WebKit can reset a pre-load seek to zero when decoding a deep link.
      // Reapply only the parked cue, never interrupt an arrival or gesture.
      if (cinematic && !animation) seek(video, shots[goal].frame);
      reveal();
    }

    function park(to: number) {
      stop();
      goal = to;
      if (!cinematic) {
        setIndex(to);
        return;
      }
      const frame = shots[to].frame;
      setIndex(compose(layer, frame));
      // Keep the parked video underneath, including if the photo fails.
      seek(video, frame);
      reveal();
      const photo = photos[to];
      if (!photo) return;
      const photoLayer = photo.parentElement!;
      still = photoLayer;
      void photo.decode().then(
        () => {
          // A new gesture, navigation or teardown invalidates this stop.
          if (still === photoLayer) photoLayer.dataset.still = "true";
        },
        () => {
          if (still === photoLayer) reveal();
        },
      );
    }

    function finish() {
      park(goal);
      if (goal === exit) process.scrollIntoView({ behavior: "smooth" });
    }

    function play(to: number, arrival = false) {
      // A gesture during the arrival extends the take to the first service.
      const from = arrival
        ? 0
        : entering
          ? video.currentTime * fps
          : shots[goal].frame;
      const end = shots[to].frame;
      // Play at the rendered pace, including the longer orbit and departure.
      // There are no duplicate hold frames. park() seeks to the exact cue.
      const seconds = Math.abs(end - from) / fps;
      const backwards = end < from;
      const player = backwards ? reverse : video;
      stop();
      entering = arrival;
      goal = to;

      // If play is denied or the reverse clip stalls, continue with individual
      // seeks on the primary film, starting at the last frame we displayed.
      let manual = false;
      let restoredCue = false;
      let frame = from;
      let progressAt = performance.now();
      function fallback() {
        if (!animation || goal !== to || manual) return;
        if (arrival || video.error) return finish();
        player.pause();
        reversing = false;
        manual = true;
        progressAt = performance.now();
        seek(video, Math.round(frame));
        reveal();
      }

      function tick(now: number) {
        const ready = !video.seeking && video.readyState >= 2;
        const offset = video.currentTime * fps - from;
        // WebKit can restart at zero despite a settled seek. Correct it
        // before changing the caption or revealing a late film.
        if (!backwards && !manual && offset < -cueTolerance) {
          if (video.readyState >= 1 && !video.seeking) {
            seek(video, from);
            restoredCue = true;
          }
          animation = requestAnimationFrame(tick);
          return;
        }
        // After a slow load keep the photo until the shot actually moves.
        if (
          !track.dataset.film &&
          ready &&
          (backwards ? manual && offset < -cueTolerance : offset > cueTolerance)
        )
          showFilm();
        if (manual) {
          const distance = (Math.max(0, now - progressAt) * fps) / 1000;
          if (distance >= Math.abs(end - frame)) return finish();
          if (video.readyState >= 1 && !video.seeking) {
            seek(video, Math.round(frame + (backwards ? -distance : distance)));
          }
        } else if (backwards) {
          const current = finalFrame - reverse.currentTime * fps;
          if (!reverse.seeking && reverse.readyState >= 2 && current < frame) {
            if (current <= end) return finish();
            // Let park() seek the primary once, at the end of the shot.
            // On WebKit an early hidden seek can advance its clock while
            // leaving the old picture painted. reveal() waits for seeked.
            if (!reversing) {
              reversing = true;
              layer.dataset.reverse = "true";
              showFilm();
              reverse.playbackRate = 1;
            }
            frame = current;
            progressAt = now;
          } else if (reverse.error || now - progressAt > 1250) {
            fallback();
          }
        } else if (video.currentTime * fps >= end) {
          return finish();
        }
        const shown = backwards && !manual ? frame : video.currentTime * fps;
        setIndex(compose(layer, shown));
        animation = requestAnimationFrame(tick);
      }
      animation = requestAnimationFrame(tick);
      // Allow one extra shot duration for a lost seek. Never wait indefinitely
      // for a stalled decoder, even if it resets its clock repeatedly.
      timeout = window.setTimeout(
        () => {
          if (restoredCue && !manual && !video.paused)
            timeout = window.setTimeout(finish, seconds * 1000);
          else finish();
        },
        seconds * 1000 + 2250,
      );
      if (backwards) {
        if (reverse.error) return fallback();
        if (!reverse.hasAttribute("src")) reverse.src = getFilms().reverse;
        seek(reverse, finalFrame - from);
      }
      // Keep the reverse start near its matching still until the first paint.
      player.playbackRate = backwards ? 0.25 : 1;
      void player.play().catch(fallback);
    }

    function position() {
      return (
        -track.getBoundingClientRect().top /
        container.getBoundingClientRect().height
      );
    }

    function nearest(y = position()) {
      // While navigating away Next can briefly hide the route. A zero-height
      // stage has no scroll position, so keep its last valid cue.
      if (!Number.isFinite(y)) return goal;
      // The top of #ablauf leaves only the header's height of the tour visible.
      // An upward gesture from a direct link should reverse the departure too.
      if (cinematic && y >= exit - 0.25) return exit;
      return Math.max(0, Math.min(stops.length - 1, Math.round(y)));
    }

    function sync() {
      // Preserve direct links, native scrolling below the tour, browser
      // history and keyboard/scrollbar jumps without playing intervening clips.
      if (compact.matches || dialogOpen()) return;
      const y = position();
      if (goal === exit) {
        if (animation && Math.abs(y - lastStop) < 0.01) return;
        if (!animation && y > lastStop) return;
      }
      const next = nearest(y);
      if (next !== goal || (goal === exit && animation)) park(next);
    }

    // A native upward flick can start below the tour and stop partway
    // through the black departure frame. Finish the reverse entrance once
    // the page has settled, without touching normal scrolling below it.
    function resumeTour() {
      if (goal !== exit || animation) return;
      const y = position();
      if (y > lastStop && y < exit - 0.25 && accepts(-1)) advance(-1);
    }

    function configure() {
      const enabled =
        !compact.matches &&
        !reduced.matches &&
        !connection?.saveData &&
        !video.error &&
        stops.length === exit &&
        !!video.canPlayType("video/mp4");
      if (compact.matches) delete track.dataset.enhanced;
      else track.dataset.enhanced = "true";
      if (enabled === cinematic && video.hasAttribute("src")) return;
      stop();
      window.clearTimeout(posterTimeout);
      cinematic = enabled;
      if (cinematic) {
        track.dataset.film = "loading";
        video.defaultMuted = true;
        video.muted = true;
        video.playsInline = true;
        video.src = getFilms().forward;
        // Keep loading behind the current photo. A late decode alone
        // must never start the arrival or replace the photo while reading.
        posterTimeout = window.setTimeout(() => {
          delete track.dataset.film;
          delete layer.dataset.reverse;
          park(nearest());
        }, 2800);
      } else {
        delete track.dataset.film;
        delete layer.dataset.reverse;
        for (const clip of [video, reverse]) {
          if (clip.hasAttribute("src")) {
            clip.removeAttribute("src");
            clip.load();
          }
        }
      }
      if (!compact.matches) park(nearest());
    }

    function canAnimate() {
      // Photo navigation stays native while loading. Resume from whichever
      // stop the visitor reached, and consume momentum during the shot.
      return (
        cinematic &&
        (!!track.dataset.film ||
          !!animation ||
          (!video.seeking &&
            video.readyState >= 2 &&
            Math.abs(video.currentTime * fps - shots[goal].frame) <=
              cueTolerance))
      );
    }

    function accepts(direction: number) {
      if (
        !canAnimate() ||
        (window.visualViewport?.scale ?? 1) > 1.01 ||
        dialogOpen() ||
        document.querySelector("#menue:not([hidden])")
      )
        return false;
      const y = position();
      if (goal === exit && !animation) return direction < 0 && y < exit;
      return y >= -0.01 && y <= lastStop + 0.01 && (direction > 0 || goal > 0);
    }

    function advance(direction: number) {
      // A second wheel event, key repeat or another flick during a shot must
      // never skip it. The arrival can continue directly to the first stop.
      if (animation && !entering) return;
      const next = goal + direction;
      if (next < 0 || next > exit) return;
      stops[next]?.scrollIntoView({ behavior: "instant" });
      play(next);
    }

    let lastWheel = -Infinity;
    let lastDelta = 0;
    function wheel(event: WheelEvent) {
      const { deltaX, deltaY } = event;
      if (
        !event.cancelable ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        Math.abs(deltaY) <= Math.abs(deltaX) ||
        !accepts(deltaY)
      )
        return;
      event.preventDefault();
      const gap = event.timeStamp - lastWheel;
      const tail =
        deltaY * lastDelta > 0 && Math.abs(deltaY) < Math.abs(lastDelta);
      lastWheel = event.timeStamp;
      lastDelta = deltaY;
      if (gap > (tail ? 350 : 180)) advance(Math.sign(deltaY));
    }

    let origin: Touch | undefined;
    let handled = false;
    function start(event: TouchEvent) {
      origin = event.touches.length === 1 ? event.touches[0] : undefined;
      handled = false;
    }
    function swipe(event: TouchEvent) {
      if (!origin || !event.cancelable || event.touches.length !== 1) return;
      if (handled) return event.preventDefault();
      const finger = event.touches[0];
      const delta = origin.clientY - finger.clientY;
      if (
        Math.abs(delta) <= Math.abs(origin.clientX - finger.clientX) ||
        !accepts(delta)
      )
        return;
      event.preventDefault();
      if (Math.abs(delta) >= 24) {
        handled = true;
        advance(Math.sign(delta));
      }
    }

    function key(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.isComposing ||
        (event.target instanceof Element &&
          event.target.closest(
            "input, textarea, select, [contenteditable], dialog, summary",
          ))
      )
        return;
      if (event.key === "Escape" && animation && accepts(1)) {
        finish();
        return;
      }
      const space =
        event.key === " " && !(event.target instanceof HTMLButtonElement);
      const back =
        event.key === "ArrowUp" ||
        event.key === "PageUp" ||
        (space && event.shiftKey);
      if (
        !back &&
        !space &&
        event.key !== "ArrowDown" &&
        event.key !== "PageDown"
      )
        return;
      if (!accepts(back ? -1 : 1)) return;
      event.preventDefault();
      if (!event.repeat) advance(back ? -1 : 1);
    }

    function click(event: MouseEvent) {
      if (
        !canAnimate() ||
        event.defaultPrevented ||
        event.button ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey
      )
        return;
      if (!(event.target instanceof Element)) return;
      if (entering && event.target.closest("[aria-haspopup='dialog']"))
        finish();
      const link = event.target.closest<HTMLAnchorElement>("a[href^='#']");
      if (!link) return;
      const next = [...stops, process].findIndex(
        (stop) => "#" + stop.id === link.hash,
      );
      if (next < 0 || Math.abs(next - goal) !== 1) return;
      event.preventDefault();
      if (animation && !entering) return;
      history.pushState(null, "", link.hash);
      advance(next - goal);
    }

    const observer = new ResizeObserver(sync);
    observer.observe(container);
    configure();
    const link = document.getElementById(location.hash.slice(1));
    if (link && track.closest("main")?.contains(link)) {
      link.scrollIntoView({ behavior: "instant" });
      sync();
    }
    if (cinematic && !location.hash && window.scrollY < 1) {
      video.currentTime = 0;
      play(0, true);
    }
    const controller = new AbortController();
    const { signal } = controller;
    window.addEventListener("scroll", sync, { signal, passive: true });
    window.addEventListener("scrollend", resumeTour, { signal });
    window.addEventListener("wheel", wheel, { signal, passive: false });
    window.addEventListener("touchstart", start, { signal, passive: true });
    window.addEventListener("touchmove", swipe, { signal, passive: false });
    window.addEventListener("keydown", key, { signal });
    container.addEventListener("click", click, { signal });
    video.addEventListener("loadeddata", showInitialFrame, { signal });
    video.addEventListener("seeked", reveal, { signal });
    video.addEventListener("error", configure, { signal });
    compact.addEventListener("change", configure, { signal });
    reduced.addEventListener("change", configure, { signal });
    connection?.addEventListener?.("change", configure, { signal });
    return () => {
      controller.abort();
      stop();
      window.clearTimeout(posterTimeout);
      observer.disconnect();
    };
  }, [active, getFilms]);

  return { index, filmRef, reverseRef, story, stage, getFilms };
}

export function StudioFilm({ getFilms }: { getFilms: typeof tourFilms }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  function open() {
    const video = player.current!;
    setFailed(false);
    dialog.current!.showModal();
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.src = getFilms().forward;
    // Keep native controls available if the browser blocks playback.
    void video.play().catch(() => {
      if (video.error) setFailed(true);
    });
  }

  return (
    <>
      <button
        type="button"
        className={styles.play}
        aria-label="3D-Film ansehen"
        aria-haspopup="dialog"
        onClick={open}
      >
        <span>
          <Play aria-hidden size={15} fill="currentColor" />
        </span>
        <span>3D-Film</span>
      </button>
      <dialog
        className={styles.cinema}
        ref={dialog}
        aria-label="LF Detail – 3D-Film"
        onClose={() => player.current?.pause()}
      >
        <div>
          <p className={styles.label}>LF Detail</p>
          <button
            type="button"
            aria-label="Film schließen"
            onClick={() => dialog.current?.close()}
          >
            <X size={21} />
          </button>
        </div>
        <video
          ref={player}
          hidden={failed}
          muted
          playsInline
          controls
          preload="none"
          aria-label="Porsche 911 Turbo S von der Einfahrt über Lackpflege, Motorraum und Innenraum bis zur Ausfahrt"
          onError={() => setFailed(true)}
        />
        {failed && (
          <p role="status">
            Der Film konnte nicht geladen werden. Sie können alle Leistungen und
            Preise auch ohne Film ansehen.
          </p>
        )}
      </dialog>
    </>
  );
}
