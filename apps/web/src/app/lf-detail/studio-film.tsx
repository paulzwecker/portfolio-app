import { useEffect, useRef, useState } from "react";
import { Play, X } from "lucide-react";
import styles from "./studio.module.css";

const film = "/lf-detail/gt-vi.mp4";
const fps = 24;

// GT VI uses zero-based video frames. The camera already eases into each
// photograph in Blender. Switch the copy when each hinge starts to move.
const shots = [
  { position: 0, frame: 44, detail: 0 },
  { position: 1.3, frame: 80, detail: 1 },
  { position: 2.4, frame: 101, detail: 0.5 },
  { position: 4.3, frame: 158, detail: 0.6, captionFrame: 122 },
  { position: 6.8, frame: 236, detail: 0.7, captionFrame: 194 },
];
const departure = { distance: 2.5, frame: 321, detail: 0 };
const profileFrame = 282;
const hold = 0.14;

const clamp = (n: number) => Math.min(1, Math.max(0, n));

function ease(value: number) {
  const x = clamp(value);
  return x * x * (3 - 2 * x);
}

export function useTour() {
  const story = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const filmRef = useRef<HTMLVideoElement>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const track = story.current!;
    const container = stage.current!;
    const video = filmRef.current!;
    const layer = video.parentElement!;
    const panels = Array.from(container.querySelectorAll("article"));
    const stops = Array.from(
      track.querySelectorAll<HTMLElement>(":scope > span"),
    );
    const compact = window.matchMedia("(max-height: 639px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const savingData = (
      navigator as Navigator & {
        connection?: { saveData?: boolean };
      }
    ).connection?.saveData;
    let cinematic = false;
    let pending = 0;
    let lastFrame = -1;
    let target = 0;
    let hasImage = false;
    let entering = false;
    let entryTimer = 0;

    function pauseEntry() {
      if (!entering) return;
      entering = false;
      window.clearTimeout(entryTimer);
      video.pause();
    }

    function skipEntry() {
      if (!entering) return;
      pauseEntry();
      requestUpdate();
    }

    function update() {
      pending = 0;
      if (compact.matches) return;
      const position = Math.max(
        0,
        -track.getBoundingClientRect().top / container.offsetHeight,
      );
      // Only a fresh visit at the top plays the arrival. Scrolling takes
      // priority immediately, even while the first frame is still loading.
      if (entering) {
        if (
          !video.error &&
          position < 0.002 &&
          video.currentTime < shots[0].frame / fps
        ) {
          if (!video.paused && video.readyState >= 2) {
            layer.style.opacity = "1";
            requestUpdate();
          }
          return;
        }
        pauseEntry();
      }
      let start = 0;
      while (start < panels.length - 2 && position >= point(start + 1)) start++;
      const distance = point(start + 1) - point(start);
      const fraction = clamp((position - point(start)) / distance);
      const remaining = position - point(panels.length - 1);
      const leaving = remaining > 0;
      let showNext = fraction >= 0.5;
      if (cinematic) {
        const from = leaving ? shots[shots.length - 1] : shots[start];
        const to = leaving ? departure : shots[start + 1];
        const travel = leaving ? departure.distance : distance;
        const progress = clamp(
          (position - from.position - hold) /
            (travel - (leaving ? hold : 2 * hold)),
        );
        const frame = from.frame + (to.frame - from.frame) * progress;
        target = Math.round(frame);
        const caption = shots[start + 1].captionFrame;
        // Match each close-up photo. Pull back as the hood or door opens
        // and stay wide once the whole car is in profile on the way out.
        const wideFrame = leaving ? profileFrame : caption;
        let wide = 0;
        if (wideFrame !== undefined) {
          wide = ease(
            leaving || frame <= wideFrame
              ? (frame - from.frame) / (wideFrame - from.frame)
              : (to.frame - frame) / (to.frame - wideFrame),
          );
        }
        const detail = from.detail + (to.detail - from.detail) * ease(progress);
        layer.style.setProperty("--detail", String(detail * (1 - wide)));
        layer.style.setProperty("--wide", String(wide));
        if (!leaving && hasImage && !video.error && caption !== undefined) {
          showNext = target >= caption;
        }
      }
      const current = showNext ? start + 1 : start;
      setIndex(current);
      panels.forEach((panel, i) => {
        const offset = start + fraction - i;
        const alpha = reduced.matches
          ? Number(current === i)
          : clamp(2 - 3 * Math.abs(offset));
        panel.style.setProperty("--alpha", String(alpha));
        panel.style.setProperty(
          "--travel",
          String(reduced.matches ? 0 : Math.min(1, Math.abs(offset))),
        );
      });

      if (!cinematic) return;
      const edge = leaving
        ? remaining
        : Math.min(fraction, 1 - fraction) * distance;
      // Seeking can drop readyState to HAVE_METADATA even though the last
      // image is still displayed. Keep it visible during continuous scrolling.
      if (video.readyState >= 2) hasImage = true;
      // Finish the dissolve in CSS even when a wheel or finger stops halfway
      // between the photograph and the animated model.
      layer.style.opacity = hasImage && !video.error && edge > 0.16 ? "1" : "0";
      seek();
    }
    function seek() {
      // Only one seek in flight. Its completion picks up the latest scroll
      // target directly, so a change of direction never builds a queue.
      if (
        !cinematic ||
        video.error ||
        video.readyState < 1 ||
        video.seeking ||
        target === lastFrame
      )
        return;
      lastFrame = target;
      video.currentTime = (target + 0.25) / fps;
    }
    function point(i: number) {
      return cinematic ? shots[i].position : i;
    }
    function requestUpdate() {
      if (!pending) pending = requestAnimationFrame(update);
    }
    function configure() {
      cinematic =
        !compact.matches &&
        !reduced.matches &&
        !savingData &&
        shots.length === panels.length &&
        !!video.canPlayType("video/mp4");
      pauseEntry();
      const length =
        point(panels.length - 1) +
        1 +
        (cinematic && !video.error ? departure.distance : 0);
      if (compact.matches) {
        delete track.dataset.enhanced;
        panels.forEach((panel) => panel.removeAttribute("style"));
      } else {
        track.dataset.enhanced = "true";
        track.style.setProperty("--count", String(length));
      }
      stops.forEach((stop, i) => {
        stop.style.top = (100 * point(i)) / length + "%";
      });
      if (cinematic && !video.hasAttribute("src")) {
        video.src = film;
      } else if (!cinematic) {
        layer.style.opacity = "0";
        if (video.hasAttribute("src")) {
          video.removeAttribute("src");
          video.load();
          lastFrame = -1;
          hasImage = false;
        }
      }
      requestUpdate();
    }
    const observer = new ResizeObserver(requestUpdate);
    observer.observe(container);
    configure();
    // Native smooth scrolling may already be heading for the pre-hydration
    // location of a service or a section after the newly extended tour.
    const link = document.getElementById(location.hash.slice(1));
    if (link && track.closest("main")?.contains(link)) {
      link.scrollIntoView({ behavior: "instant" });
    }
    if (cinematic && !location.hash && window.scrollY < 1) {
      entering = true;
      // A stalled connection or blocked autoplay must not hide the hero.
      entryTimer = window.setTimeout(skipEntry, 3500);
      void video.play().then(() => {
        if (entering) requestUpdate();
      }, skipEntry);
    }
    window.addEventListener("scroll", requestUpdate, { passive: true });
    video.addEventListener("loadedmetadata", requestUpdate);
    video.addEventListener("loadeddata", requestUpdate);
    video.addEventListener("seeked", seek);
    video.addEventListener("error", configure);
    compact.addEventListener("change", configure);
    reduced.addEventListener("change", configure);
    return () => {
      pauseEntry();
      cancelAnimationFrame(pending);
      observer.disconnect();
      window.removeEventListener("scroll", requestUpdate);
      video.removeEventListener("loadedmetadata", requestUpdate);
      video.removeEventListener("loadeddata", requestUpdate);
      video.removeEventListener("seeked", seek);
      video.removeEventListener("error", configure);
      compact.removeEventListener("change", configure);
      reduced.removeEventListener("change", configure);
    };
  }, []);

  return { index, filmRef, story, stage };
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
          aria-label="GT VI von der Einfahrt über Lackpflege, Motorraum und Innenraum bis zur Ausfahrt"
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
