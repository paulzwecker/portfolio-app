import { useState, useSyncExternalStore } from "react";
import {
  ArrowUpRight,
  MapPin,
  Navigation,
  Map as MapIcon,
  X,
} from "lucide-react";
import { getOpeningHours } from "./opening-hours";
import { appointment } from "./services";
import styles from "./studio.module.css";

const street = "Wolfartsweierer Str. 42a";
const city = "76137 Karlsruhe";
export const address = street + ", " + city;
export const directions =
  "https://www.google.com/maps/dir/?api=1&destination=" +
  encodeURIComponent(address) +
  "&travelmode=driving&dir_action=navigate";
const mapSource =
  "https://maps.google.com/maps?q=" +
  encodeURIComponent(address) +
  "&t=m&z=15&hl=de&ie=UTF8&output=embed";

function subscribe(notify: () => void) {
  let timer: number;
  function refresh() {
    window.clearTimeout(timer);
    timer = window.setTimeout(refresh, 60_000 - (Date.now() % 60_000));
    notify();
  }
  refresh();
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("pageshow", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

function useHours() {
  // Avoid a stale "open" sign on cached HTML or before hydration.
  const minute = useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / 60_000),
    () => null,
  );
  return minute === null ? null : getOpeningHours(new Date(minute * 60_000));
}

export function HeaderHours() {
  const hours = useHours();
  return (
    <a
      className={styles.sign}
      href="#anfahrt"
      data-open={hours?.open}
      aria-label={
        hours
          ? hours.status + " – Öffnungszeiten und Anfahrt"
          : "Öffnungszeiten und Anfahrt"
      }
    >
      <span className={styles.signFull}>
        {hours?.status ?? "Öffnungszeiten"}
      </span>
      <span className={styles.signShort}>
        {hours ? (hours.open ? hours.status : "Geschlossen") : "Zeiten"}
      </span>
    </a>
  );
}

function MapPanel() {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={styles.mapPanel}>
      <div className={styles.map}>
        {loaded ? (
          <iframe
            src={mapSource}
            title="LF Detail in Google Maps"
            referrerPolicy="no-referrer"
            allowFullScreen
          />
        ) : (
          <a
            className={styles.sketch}
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Route zu LF Detail in Google Maps starten"
          >
            <svg
              viewBox="0 0 640 310"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
            >
              <g fill="none" stroke="#363431" strokeWidth="2">
                <path d="M-20 142 395 -20M38 182 462 -20M-10 82 245 -21M-16 29 121 -26M126 -18 220 89M55 8 163 151M202 -35 313 68M-18 83 99 216M6 169 73 243M170 82 133 122" />
                <path d="M-20 220 158 136 295 69 495 -20M-20 229 161 145 298 78 500 -14M305 74 315 102 421 49 560 -15M462 25 496 93 644 34M417 51 438 107 669 16M488 71 550 45 541 28" />
                <path d="M265 38 216 60 162 89 252 181 304 162M351 328 423 256 530 281 616 223M431 328 503 243 604 266M347 300 613 311M518 321 616 219 675 193" />
              </g>
              <g stroke="#484642" fill="none" strokeWidth="1">
                {[0, 6, 12, 18, 24, 30, 36].map((offset) => (
                  <path
                    key={offset}
                    transform={"translate(0 " + offset + ")"}
                    d="M-25 293 Q178 204 312 195 T670 106"
                  />
                ))}
              </g>
              <path
                d="M225 -10Q266 31 279 88T351 174Q426 203 315 336"
                stroke="#272421"
                fill="none"
                strokeWidth="19"
              />
              <path
                d="M225 -10Q266 31 279 88T351 174Q426 203 315 336"
                stroke="#bb9975"
                fill="none"
                strokeWidth="2.5"
              />
              <g fill="#c6b8a7" fontSize="14">
                <text x="209" y="126" transform="rotate(32 209 126)">
                  Wolfartsweierer Str.
                </text>
                <text x="376" y="60" transform="rotate(-24 376 60)">
                  Ostring
                </text>
              </g>
            </svg>
            <span className={styles.marker}>
              <MapPin size={22} /> LF Detail
            </span>
            <span className={styles.sketchLabel}>Anfahrtsskizze</span>
            <span className={styles.mapRoute}>
              <Navigation size={16} /> Route starten
            </span>
          </a>
        )}
      </div>
      <div className={styles.mapChoice}>
        <button
          type="button"
          onClick={() => setLoaded(!loaded)}
          aria-expanded={loaded}
        >
          {loaded ? (
            <>
              <X size={16} /> Karte schließen
            </>
          ) : (
            <>
              <MapIcon size={16} /> Google Maps laden
            </>
          )}
        </button>
        {loaded ? (
          <a href={directions} target="_blank" rel="noopener noreferrer">
            <Navigation size={16} /> Route starten
          </a>
        ) : (
          <span>Beim Laden wird Ihre IP-Adresse an Google übermittelt.</span>
        )}
      </div>
    </div>
  );
}

export function Visit() {
  const hours = useHours();
  return (
    <section
      id="anfahrt"
      className={styles.location}
      aria-labelledby="visitTitle"
    >
      <div className={styles.arrival}>
        <p className={styles.label}>Anfahrt &amp; Öffnungszeiten</p>
        <h2 id="visitTitle">
          Karlsruhe <em>Oststadt.</em>
        </h2>
      </div>
      <div className={styles.routeCopy}>
        <a
          className={styles.address}
          href={directions}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MapPin size={19} />
          <span>
            {street}, <span>{city}</span>
          </span>{" "}
          <ArrowUpRight size={15} />
        </a>
        <p>
          Zwischen Subway und der BFT-Tankstelle. Bitte nutzen Sie die Einfahrt
          der Tankstelle.
        </p>
        <a
          className={styles.primary}
          href={appointment()}
          target="_blank"
          rel="noopener noreferrer"
        >
          Termin anfragen <ArrowUpRight size={17} />
        </a>
      </div>
      <MapPanel />
      <div className={styles.schedule}>
        <div>
          <div
            className={styles.sign}
            data-open={hours?.open}
            aria-live="polite"
          >
            {hours?.status ?? "Öffnungszeiten"}
          </div>
          <p>Mo–Fr 8–17 Uhr · Sa 8–14 Uhr</p>
        </div>
        {hours && (
          <ol className={styles.days} aria-label="Öffnungszeiten dieser Woche">
            {hours.days.map(({ label, hours, date, today, reason }) => (
              <li
                key={date}
                aria-current={today ? "date" : undefined}
                title={reason}
              >
                <time dateTime={date}>
                  {label}
                  <span>
                    {date.slice(8)}.{date.slice(5, 7)}.
                  </span>
                </time>
                {hours === "geschlossen" ? (
                  <>
                    <span className={styles.closed}>geschlossen</span>
                    <span className={styles.shortClosed}>zu</span>
                  </>
                ) : (
                  <span>{hours}</span>
                )}
                {reason && <span className="sr-only">{reason}</span>}
              </li>
            ))}
          </ol>
        )}
      </div>
      <p className={styles.closures}>
        An gesetzlichen Feiertagen in Baden-Württemberg, Heiligabend und
        Silvester geschlossen.
      </p>
      <a
        className={styles.partner}
        href="https://www.oelwechselstation.de"
        target="_blank"
        rel="noopener noreferrer"
      >
        <span>
          Direkt nebenan <span>Ölwechsel ohne Termin</span>
        </span>
        <span>
          Zur Ölwechselstation <ArrowUpRight size={17} />
        </span>
      </a>
    </section>
  );
}
