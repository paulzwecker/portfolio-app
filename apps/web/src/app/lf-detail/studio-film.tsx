import { useEffect, useRef, useState } from "react";
import { Play, X } from "lucide-react";
import styles from "./studio.module.css";

const film = "/lf-detail/studio-v1.mp4";
const fps = 24;

// Frame numbers in the continuous camera take. Longer moves (especially the
// trip from the engine around to the driver's seat) get more scroll distance.
const shots = [
  { position: 0, frame: 0 },
  { position: 1.3, frame: 32 },
  { position: 2.4, frame: 55 },
  // Introduce each service as its panel begins to open.
  { position: 4, frame: 92, captionAt: 0.22 },
  { position: 6.7, frame: 168, captionAt: 0.43 },
];

const clamp = (n: number) => Math.min(1, Math.max(0, n));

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

    function update() {
      pending = 0;
      if (compact.matches) return;
      const position = Math.max(
        0,
        -track.getBoundingClientRect().top / container.offsetHeight,
      );
      let start = 0;
      while (start < panels.length - 2 && position >= point(start + 1)) start++;
      const distance = point(start + 1) - point(start);
      const fraction = clamp((position - point(start)) / distance);
      const changeAt =
        cinematic && hasImage && !video.error
          ? (shots[start + 1].captionAt ?? 0.5)
          : 0.5;
      const current = fraction < changeAt ? start : start + 1;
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
      const edge = Math.min(fraction, 1 - fraction) * distance;
      const from = shots[start].frame;
      const to = shots[start + 1].frame;
      target = Math.round(
        from +
          (to - from) * clamp((fraction * distance - 0.14) / (distance - 0.28)),
      );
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
      const length = point(panels.length - 1) + 1;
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
    window.addEventListener("scroll", requestUpdate, { passive: true });
    video.addEventListener("loadedmetadata", requestUpdate);
    video.addEventListener("loadeddata", requestUpdate);
    video.addEventListener("seeked", seek);
    video.addEventListener("error", requestUpdate);
    compact.addEventListener("change", configure);
    reduced.addEventListener("change", configure);
    return () => {
      cancelAnimationFrame(pending);
      observer.disconnect();
      window.removeEventListener("scroll", requestUpdate);
      video.removeEventListener("loadedmetadata", requestUpdate);
      video.removeEventListener("loadeddata", requestUpdate);
      video.removeEventListener("seeked", seek);
      video.removeEventListener("error", requestUpdate);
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
          aria-label="Kamerafahrt um das Coupé mit Blick unter die Motorhaube und durch die geöffnete Fahrertür"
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
