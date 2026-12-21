import { useEffect, useRef, useState } from "react";
import { Play, X } from "lucide-react";
import styles from "./studio.module.css";

const film = "/lf-detail/911-v3.mp4";
const reverseFilm = "/lf-detail/911-v3-back.mp4";
const fps = 24;
// Keep rounded media clocks (up to 100 ms) inside the five-frame hold.
const cueTolerance = 1.5;

// Zero-based cues in the encoded film. Each stop sits in the middle of
// five identical frames so a late pause stays on the same image.
// The drive-away hands scrolling back to the process section.
const shots = [
  { frame: 46, detail: 0 },
  { frame: 86, detail: 0.65 },
  { frame: 111, detail: 0.5 },
  { frame: 172, detail: 0.35, captionFrame: 137 },
  { frame: 254, detail: 0.4, captionFrame: 212 },
  { frame: 341, detail: 0, captionFrame: 302 },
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

export function useTour() {
  const story = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const filmRef = useRef<HTMLVideoElement>(null);
  const reverseRef = useRef<HTMLVideoElement>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const track = story.current!;
    const container = stage.current!;
    const video = filmRef.current!;
    const reverse = reverseRef.current!;
    const layer = video.parentElement!;
    const dialog = container.querySelector("dialog")!;
    const stops = Array.from(
      track.querySelectorAll<HTMLElement>(":scope > span"),
    );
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
      if (track.dataset.film && !video.seeking && video.readyState >= 2) {
        if (!reversing) delete layer.dataset.reverse;
        if (track.dataset.film === "loading") showFilm();
      }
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
      // Keep exactly this decoded frame on screen until the next gesture.
      seek(video, frame);
      reveal();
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
      // Pause one frame into the hold and settle on its center. That
      // leaves three frames of tolerance for a busy browser compositor.
      const pauseAt = to === exit ? end : end + Math.sign(from - end);
      const duration = Math.abs(end - from) / fps;
      const seconds = entering
        ? duration
        : Math.min(2.4, Math.max(1.2, duration));
      const backwards = end < from;
      const player = backwards ? reverse : video;
      const rate = duration / seconds;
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
          const distance = (Math.max(0, now - progressAt) * rate * fps) / 1000;
          if (distance >= Math.abs(end - frame)) return finish();
          if (video.readyState >= 1 && !video.seeking) {
            seek(video, Math.round(frame + (backwards ? -distance : distance)));
          }
        } else if (backwards) {
          const current = finalFrame - reverse.currentTime * fps;
          if (!reverse.seeking && reverse.readyState >= 2 && current < frame) {
            if (current <= pauseAt) return finish();
            // The very first reverse frame covers the primary. Decode the
            // destination behind it, ready for a cut on the identical frame.
            if (!reversing) {
              reversing = true;
              layer.dataset.reverse = "true";
              showFilm();
              reverse.playbackRate = rate;
              seek(video, end);
            }
            frame = current;
            progressAt = now;
          } else if (reverse.error || now - progressAt > 1250) {
            fallback();
          }
        } else if (video.currentTime * fps >= pauseAt) {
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
        if (!reverse.hasAttribute("src")) reverse.src = reverseFilm;
        seek(reverse, finalFrame - from);
      }
      // Keep the reverse start near its matching still until the first paint.
      player.playbackRate = backwards ? 0.25 : rate;
      void player.play().catch(fallback);
    }

    function position() {
      return (
        -track.getBoundingClientRect().top /
        container.getBoundingClientRect().height
      );
    }

    function nearest(y = position()) {
      // The top of #ablauf leaves only the header's height of the tour visible.
      // An upward gesture from a direct link should reverse the departure too.
      if (cinematic && y >= exit - 0.25) return exit;
      return Math.max(0, Math.min(stops.length - 1, Math.round(y)));
    }

    function sync() {
      // Preserve direct links, native scrolling below the tour, browser
      // history and keyboard/scrollbar jumps without playing intervening clips.
      if (compact.matches || dialog.open) return;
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
        video.src = film;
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
        dialog.open ||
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
  }, []);

  return { index, filmRef, reverseRef, story, stage };
}

export function StudioFilm() {
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  function open() {
    const video = player.current!;
    setFailed(false);
    dialog.current!.showModal();
    video.src = film;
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
            Der Film konnte nicht geladen werden. Die Fototour bleibt auf der
            Seite verfügbar.
          </p>
        )}
      </dialog>
    </>
  );
}
