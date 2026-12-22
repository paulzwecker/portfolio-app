import { useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, ArrowUpRight, Clock3 } from "lucide-react";
import leather from "./images/lst-leder-detail.webp";
import finish from "./images/lst-aussen-detail.webp";
import engine from "./images/lf-trockeneis-motorraum.webp";
import cabin from "./images/lf-galerie-cockpit.webp";
import { type OfferId, offers } from "./offers";
import styles from "./studio.module.css";

// Illustrations and package details from lf-detail.de/leistungen, not client cases.
const examples = [
  {
    image: leather,
    alt: "Cognacfarbene Ledersitze eines Klassikers im Seitenlicht",
    id: "pflege" as const,
    title: "Lack und Leder",
    description:
      "Was soll wieder glänzen, was seine Patina behalten? Wir stimmen die mehrstufige Politur auf den Lack ab und pflegen Leder und Kunststoff im Innenraum.",
  },
  {
    image: finish,
    alt: "Wassertropfen auf einer dunklen Motorhaube unter Lichtstreifen",
    id: "keramik" as const,
    title: "Schutz für den Lack",
    description:
      "Nach der Handwäsche prüfen wir den Lack und polieren ihn in einem Durchgang. Auf der versiegelten Oberfläche perlt Wasser leichter ab.",
  },
  {
    image: engine,
    alt: "Illustration einer Trockeneisreinigung, links gereinigter Motor, rechts noch verschmutzt",
    generated: true,
    id: "motor" as const,
    title: "Bis in die Winkel",
    description:
      "Ölreste sitzen oft dort, wo man mit einem Tuch kaum hinkommt. Mit Trockeneis reinigen wir geeignete Stellen im Motorraum ohne Demontage, Wasser oder Reinigungsmittel.",
  },
  {
    image: cabin,
    alt: "Dunkles Cockpit mit Lenkrad, Armaturen und Mittelkonsole",
    id: "dampf" as const,
    title: "Frische im Innenraum",
    description:
      "In Fugen und an Sitznähten sammelt sich mit der Zeit Schmutz. An geeigneten Stellen lösen wir ihn mit Heißdampf, ganz ohne chemische Reinigungsmittel.",
  },
];

export function Workshop({ choose }: { choose: (id: OfferId) => void }) {
  const [index, setIndex] = useState(0);
  const example = examples[index];
  const { packageName, price, time } = offers[example.id];
  const touchStart = useRef<React.Touch | null>(null);
  function step(direction: number) {
    setIndex(
      (current) => (current + direction + examples.length) % examples.length,
    );
  }

  return (
    <section id="werkstatt" className={styles.workshop} aria-labelledby="team">
      <div className={styles.team}>
        <div>
          <p className={styles.label}>Die Werkstatt · Karlsruhe</p>
          <h2 id="team">
            Luca <em>&amp; Felix.</em>
          </h2>
        </div>
        <div>
          <p>
            Wir sind zwei Freunde, die Autos lieben. Am schönsten ist der
            Moment, wenn Sie bei der Abholung um Ihr Auto gehen und grinsen.
          </p>
          <a
            className={styles.textLink}
            href="https://www.instagram.com/lfdetail76/"
            target="_blank"
            rel="noopener noreferrer"
          >
            LF Detail auf Instagram <ArrowUpRight size={16} />
          </a>
        </div>
      </div>
      <div
        className={styles.showcase}
        role="group"
        aria-label="Leistungsbeispiele"
      >
        <figure>
          <Image
            unoptimized
            key={packageName}
            src={example.image}
            alt={example.alt}
            onTouchStart={({ touches }) => {
              touchStart.current = touches.length === 1 ? touches[0] : null;
            }}
            onTouchEnd={({ changedTouches }) => {
              const start = touchStart.current;
              touchStart.current = null;
              if (!start) return;
              const dx = changedTouches[0].clientX - start.clientX;
              const dy = changedTouches[0].clientY - start.clientY;
              if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 2))
                step(dx < 0 ? 1 : -1);
            }}
          />
          <figcaption>
            Beispielbild{example.generated && " · KI-generiert"}
          </figcaption>
          <div className={styles.galleryControls}>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Vorheriges Beispiel"
            >
              <ArrowLeft size={20} />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Nächstes Beispiel"
            >
              <ArrowRight size={20} />
            </button>
          </div>
        </figure>
        <div className={styles.package}>
          <div aria-live="polite" aria-atomic="true">
            <div className={styles.position}>
              <span>
                {String(index + 1).padStart(2, "0")} /{" "}
                {String(examples.length).padStart(2, "0")}
              </span>
              {packageName}
            </div>
            <h3>
              {example.title}
              <em>.</em>
            </h3>
            <p>{example.description}</p>
            <div className={styles.price}>
              <strong>{price}</strong>
              <span>
                <Clock3 size={16} />
                {time}
              </span>
            </div>
          </div>
          <a
            href="#entwurf"
            onClick={() => choose(example.id)}
            className={styles.primary}
          >
            Paket anfragen <ArrowUpRight size={18} />
          </a>
        </div>
      </div>
      <div className={styles.pricingNote}>
        <span>
          Preise inkl. MwSt. Der genaue Preis hängt von Größe und Zustand Ihres
          Fahrzeugs ab. Wir nennen ihn vor Beginn der Arbeiten.
        </span>
        <a
          href="https://lf-detail.de/leistungen#preise"
          target="_blank"
          rel="noopener noreferrer"
        >
          Alle Pakete und Preise <ArrowUpRight size={15} />
        </a>
      </div>
    </section>
  );
}
