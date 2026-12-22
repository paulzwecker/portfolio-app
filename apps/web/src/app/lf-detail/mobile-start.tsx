import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import {
  ArrowRight,
  ArrowUpRight,
  Clock3,
  MapPin,
  Navigation,
  Pause,
  Phone,
  Play,
} from "lucide-react";
import hero from "./images/grand-tourer.webp";
import { offers, type OfferId } from "./offers";
import { callWorkshop, services } from "./services";
import { address, directions } from "./visit";
import { mobileFilms, StudioFilm } from "./studio-film";
import styles from "./studio.module.css";
import s from "./mobile-start.module.css";

const phoneLayout =
  "(max-width: 740px), (max-aspect-ratio: 9/10), (max-height: 639px) and (pointer: coarse)";

function subscribe(update: () => void) {
  const size = window.matchMedia(phoneLayout);
  size.addEventListener("change", update);
  window.addEventListener("popstate", update);
  window.addEventListener("lf-view", update);
  return () => {
    size.removeEventListener("change", update);
    window.removeEventListener("popstate", update);
    window.removeEventListener("lf-view", update);
  };
}
function view() {
  if (!window.matchMedia(phoneLayout).matches) return "desktop";
  return new URLSearchParams(location.search).get("tour") === "1"
    ? "tour"
    : "quick";
}

export function useStudioView() {
  return useSyncExternalStore(subscribe, view, () => null);
}

// Switch only the top section. Keep selections and form input when returning.
export function switchView(event: React.MouseEvent<HTMLAnchorElement>) {
  if (
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  const url = new URL(location.href);
  if (view() === "quick") url.searchParams.set("tour", "1");
  else url.searchParams.delete("tour");
  url.hash = "start";
  history.pushState(null, "", url);
  window.scrollTo({ top: 0, behavior: "instant" });
  window.dispatchEvent(new Event("lf-view"));
  requestAnimationFrame(() =>
    document
      .querySelector<HTMLElement>("main h1")
      ?.focus({ preventScroll: true }),
  );
}

function MobileFilm() {
  const ref = useRef<HTMLVideoElement>(null);
  const userPaused = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const video = ref.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (
      navigator as Navigator & {
        connection?: EventTarget & { saveData?: boolean };
      }
    ).connection;
    const controller = new AbortController();
    const { signal } = controller;
    // Keep the photo in front until actual video frames arrive. No deadline or seek.
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    let visible = false;
    function changed() {
      if (
        !visible ||
        document.hidden ||
        document.querySelector("dialog[open]") ||
        reduced.matches ||
        connection?.saveData
      ) {
        if (!video.paused) video.pause();
        return;
      }
      if (userPaused.current || !video.paused || video.ended || video.error)
        return;
      if (!video.hasAttribute("src")) video.src = mobileFilms().forward;
      void video.play().catch(() => {
        // A denied autoplay must not retry on every new intersection.
        if (
          video.paused &&
          visible &&
          !document.hidden &&
          !document.querySelector("dialog[open]")
        )
          userPaused.current = true;
      });
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      changed();
    });
    observer.observe(video);
    const dialogs = new MutationObserver(changed);
    for (const dialog of document.querySelectorAll("dialog"))
      dialogs.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    document.addEventListener("visibilitychange", changed, { signal });
    reduced.addEventListener("change", changed, { signal });
    connection?.addEventListener?.("change", changed, { signal });
    return () => {
      controller.abort();
      observer.disconnect();
      dialogs.disconnect();
      video.pause();
    };
  }, []);
  return (
    <div className={s.cinema}>
      <video
        ref={ref}
        data-preview=""
        muted
        playsInline
        preload="none"
        aria-hidden="true"
        onTimeUpdate={({ currentTarget: v }) => {
          if (!v.paused && v.readyState >= 2 && v.currentTime > 0 && !v.ended) {
            setPlaying(true);
            setPaused(false);
          }
        }}
        onPause={({ currentTarget: v }) => {
          if (!v.ended && v.currentTime > 0 && !v.error) setPaused(true);
          setPlaying(false);
        }}
        onEnded={() => {
          setPlaying(false);
          setPaused(false);
        }}
        onError={() => {
          setPlaying(false);
          setPaused(false);
        }}
      />
      <Image
        src={hero}
        unoptimized
        preload
        alt="Porsche 911 Turbo S im warmen Streiflicht"
        data-show={!playing && !paused}
      />
      <div className={s.videoActions}>
        {(playing || paused) && (
          <button
            type="button"
            className={s.pause}
            aria-label={playing ? "Film pausieren" : "Film fortsetzen"}
            onClick={() => {
              const v = ref.current!;
              userPaused.current = playing;
              if (playing) v.pause();
              else void v.play().catch(() => setPaused(false));
            }}
          >
            {playing ? (
              <Pause size={15} fill="currentColor" />
            ) : (
              <Play size={15} fill="currentColor" />
            )}
          </button>
        )}
        <StudioFilm getFilms={mobileFilms} />
      </div>
    </div>
  );
}

const packages = [
  {
    id: "basisreinigung",
    name: "Basisreinigung",
    plan: "basis",
    note: "Handwäsche & Innenraum",
  },
  {
    id: "innenraum",
    name: "Innenraumpflege",
    plan: "dampf",
    note: "Reinigung mit Heißdampf",
  },
  {
    id: "lackpolitur",
    name: "Lackpolitur",
    plan: "pflege",
    note: "Im High-End-Paket mit Innenpflege",
  },
  {
    id: "keramikversiegelung",
    name: "Keramikversiegelung",
    plan: "keramik",
    note: "Basic mit einstufiger Politur",
  },
  {
    id: "trockeneis",
    name: "Trockeneisreinigung",
    plan: "motor",
    note: "Motorraum",
  },
  {
    id: "leasing",
    name: "Leasingrückgabe",
    plan: "leasing",
    note: "Einzelfahrzeug oder Fuhrpark",
  },
] as const;

export function MobileStart({
  findOffer,
  choose,
}: {
  findOffer: () => void;
  choose: (id: OfferId) => void;
}) {
  useEffect(() => {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.closest("main")) target.scrollIntoView({ behavior: "instant" });
  }, []);
  return (
    <div className={s.quick} data-quick="" id="start">
      <div className={s.intro}>
        <div className={s.heading}>
          <p className={styles.label}>Fahrzeugaufbereitung · Karlsruhe</p>
          <h1 tabIndex={-1}>
            Präzision <em>im Detail.</em>
          </h1>
          <p>
            Politur, Keramikversiegelung, Innenraumpflege und
            Trockeneisreinigung.
          </p>
        </div>
        <MobileFilm />
        <div className={s.local}>
          <button
            type="button"
            className={s.offers}
            aria-haspopup="dialog"
            onClick={findOffer}
          >
            Angebote &amp; Preise <ArrowRight size={20} />
          </button>
          <a className={s.address} href="#anfahrt">
            <span>
              <MapPin size={15} />
              {address}
            </span>
            <small>Besuch nach Termin · Einfahrt über die Tankstelle</small>
          </a>
          <div className={s.actions}>
            <a href={callWorkshop}>
              <Phone size={17} />
              Anrufen
            </a>
            <a href={directions} target="_blank" rel="noopener noreferrer">
              <Navigation size={17} />
              Route starten
            </a>
            <a href="#anfahrt">
              <Clock3 size={17} />
              Öffnungszeiten
            </a>
          </div>
        </div>
      </div>
      <section
        id="leistungen"
        className={s.services}
        aria-label="Leistungen und Preise"
      >
        <h2>
          Unsere <em>Leistungen.</em>
        </h2>
        <div className={s.rows}>
          {packages.map(({ id, name, plan, note }) => (
            <div key={id} id={id}>
              <a href="#entwurf" onClick={() => choose(plan)}>
                <span>
                  <strong>{name}</strong>
                  <small>{note}</small>
                </span>
                <span>
                  {offers[plan].price}
                  <small>{offers[plan].time}</small>
                </span>
                <ArrowUpRight size={16} />
              </a>
            </div>
          ))}
        </div>
        <p>
          Preise inkl. MwSt. Der genaue Preis hängt von Größe und Zustand Ihres
          Autos ab.
        </p>
        <a
          className={s.assess}
          href="#entwurf"
          onClick={() => choose("bewertung")}
        >
          Kostenlose Begutachtung <ArrowUpRight size={16} />
        </a>
        <a className={s.tour} href="?tour=1" onClick={switchView}>
          <Image unoptimized src={services[3].image} alt="" />
          <span>
            <span className={styles.label}>Porsche 911</span>Interaktive Tour
            starten
          </span>
          <ArrowRight size={19} />
        </a>
      </section>
    </div>
  );
}
