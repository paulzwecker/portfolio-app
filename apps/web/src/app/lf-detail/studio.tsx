"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  MapPin,
  Menu,
  Plus,
  X,
} from "lucide-react";
import hero from "./images/grand-tourer.webp";
import coupe from "./images/coupe.webp";
import { questions, services } from "./services";
import { Inquiry } from "./inquiry";
import styles from "./studio.module.css";

const scenes = [
  {
    id: "start",
    name: "LF Detail",
    area: "Karlsruhe · Oststadt",
    image: hero,
    alt: "Graphitfarbenes Sportcoupé im warmen Streiflicht",
    description:
      "Fahrzeugaufbereitung für Premiumfahrzeuge, Sportwagen und Oldtimer.",
  },
  ...services,
];

function Logo() {
  return (
    <a
      className={styles.logo}
      href="#start"
      aria-label="LF Detail – zum Anfang"
    >
      <svg
        viewBox="0 0 66 32"
        width="56"
        aria-hidden="true"
        fill="currentColor"
      >
        <path d="M12 1H22L12.5 24H30L27 31H0Z" />
        <path d="M32 1H66L63 8H29ZM27 13H56L53 20H34L29.5 31H19.5Z" />
      </svg>
      Detail
    </a>
  );
}

function Header({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function closeOutside(event: Event) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <header className={styles.header}>
      <Logo />
      <nav aria-label="Hauptnavigation">
        <div ref={menu}>
          <button
            ref={toggle}
            type="button"
            aria-expanded={open}
            aria-controls="menue"
            onClick={() => setOpen(!open)}
          >
            <span className={styles.desktop}>
              Leistungen <ChevronDown size={15} />
            </span>
            <span className={styles.mobile}>
              {open ? <X /> : <Menu />} <span className="sr-only">Menü</span>
            </span>
          </button>
          <div className={styles.dropdown} id="menue" hidden={!open}>
            {services.map((service) => (
              <a
                key={service.id}
                href={"#" + service.id}
                onClick={() => setOpen(false)}
              >
                {service.name}
                <ArrowUpRight size={16} />
              </a>
            ))}
            <a
              className={styles.mobile}
              href="#ablauf"
              onClick={() => setOpen(false)}
            >
              Ablauf <ArrowDown size={16} />
            </a>
            <a
              className={styles.mobile}
              href="#fragen"
              onClick={() => setOpen(false)}
            >
              Häufige Fragen <ArrowDown size={16} />
            </a>
          </div>
        </div>
        <a className={styles.desktop} href="#ablauf">
          Ablauf
        </a>
        <a className={styles.desktop} href="#fragen">
          Häufige Fragen
        </a>
      </nav>
      <a className={styles.outline} href="#anfrage">
        {count ? "Anfrage (" + count + ")" : "Anfrage erstellen"}{" "}
        <ArrowUpRight size={17} />
      </a>
    </header>
  );
}

type Selection = { selected: string[]; toggle: (id: string) => void };

function Tour({ selected, toggle }: Selection) {
  const story = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const track = story.current!;
    const frame = stage.current!;
    const panels = Array.from(frame.querySelectorAll<HTMLElement>("article"));
    const compact = window.matchMedia("(max-height: 639px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let pending = 0;
    function update() {
      pending = 0;
      if (compact.matches) {
        // On shallow displays leave all panels in document flow so no actions are clipped.
        if (track.dataset.enhanced) {
          delete track.dataset.enhanced;
          panels.forEach((panel) => panel.removeAttribute("style"));
        }
        return;
      }
      track.dataset.enhanced = "true";
      const progress = Math.max(
        0,
        -track.getBoundingClientRect().top / frame.offsetHeight,
      );
      const current = Math.min(Math.round(progress), panels.length - 1);
      setIndex(current);
      panels.forEach((panel, i) => {
        const offset = Math.min(1, Math.max(-1, progress - i));
        // Keep a resting interval around each stop, then blend to the next close-up.
        const alpha = reduced.matches
          ? Number(current === i)
          : Math.min(1, Math.max(0, 2 + offset * 3));
        panel.style.opacity = String(Math.abs(offset) === 1 ? 0 : alpha);
        panel.style.setProperty(
          "--travel",
          String(reduced.matches ? 0 : Math.abs(offset)),
        );
      });
    }
    function requestUpdate() {
      if (!pending) pending = requestAnimationFrame(update);
    }
    const observer = new ResizeObserver(requestUpdate);
    observer.observe(frame);
    requestUpdate();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    compact.addEventListener("change", requestUpdate);
    reduced.addEventListener("change", requestUpdate);
    return () => {
      cancelAnimationFrame(pending);
      observer.disconnect();
      window.removeEventListener("scroll", requestUpdate);
      compact.removeEventListener("change", requestUpdate);
      reduced.removeEventListener("change", requestUpdate);
    };
  }, []);

  const previous = scenes.at(index - 1)!;
  const next = scenes[index + 1];
  return (
    <div
      ref={story}
      className={styles.story}
      style={{ "--count": scenes.length } as React.CSSProperties}
    >
      {scenes.map(({ id }, i) => (
        <span
          key={id}
          id={id}
          className={styles.stop}
          style={{ top: (100 * i) / scenes.length + "%" }}
        />
      ))}
      <div className={styles.stage} ref={stage}>
        {scenes.map(({ id, name, alt, image, area, description }, i) => {
          const chosen = selected.includes(id);
          return (
            <article
              key={id}
              className={i === 0 ? styles.hero : styles.service}
              data-current={i === index}
            >
              <div className={styles.image}>
                <Image
                  src={image}
                  alt={alt}
                  fill
                  unoptimized
                  preload={i === 0}
                />
              </div>
              <div className={styles.copy}>
                <p className={styles.label}>{area}</p>
                {i === 0 ? (
                  <h1>
                    Präzision
                    <br />
                    <em>im Detail.</em>
                  </h1>
                ) : (
                  <h2 aria-label={name}>
                    {name
                      .replace("versiegelung", "\u00adversiegelung")
                      .replace("reinigung", "\u00adreinigung")
                      .replace("pflege", "\u00adpflege")}
                  </h2>
                )}
                <p className={styles.summary}>{description}</p>
                {i === 0 ? (
                  <a className={styles.primary} href="#lackpolitur">
                    Leistungen entdecken <ArrowDown size={18} />
                  </a>
                ) : (
                  <button
                    type="button"
                    aria-pressed={chosen}
                    className={styles.primary}
                    onClick={() => toggle(id)}
                  >
                    {chosen ? "In der Anfrage" : "Zur Anfrage hinzufügen"}
                    {chosen ? <Check size={18} /> : <Plus size={18} />}
                  </button>
                )}
              </div>
            </article>
          );
        })}
        <div className={styles.controls}>
          <a href={next ? "#" + next.id : "#ablauf"} className={styles.scroll}>
            <span aria-hidden="true" />
            {next ? "Scrollen" : "Zum Ablauf"}
          </a>
          <div className={styles.pager}>
            <span className="sr-only" aria-live="polite">
              {scenes[index].name}
            </span>
            <span className={styles.counter} aria-hidden="true">
              0{index + 1}
              <span>
                <i
                  style={{
                    transform: "scaleX(" + (index + 1) / scenes.length + ")",
                  }}
                />
              </span>
              0{scenes.length}
            </span>
            <a
              href={"#" + previous.id}
              aria-label={"Zurück zu " + previous.name}
            >
              <ArrowLeft size={20} />
            </a>
            <a
              href={next ? "#" + next.id : "#ablauf"}
              aria-label={next ? "Weiter zu " + next.name : "Weiter zum Ablauf"}
            >
              <ArrowRight size={20} />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DetailingStudio() {
  const [selected, setSelected] = useState<string[]>([]);
  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  }
  return (
    <div lang="de" className={styles.site}>
      <Header count={selected.length} />
      <main>
        <Tour selected={selected} toggle={toggle} />
        <section id="ablauf" className={styles.process}>
          <div>
            <p className={styles.label}>Ablauf</p>
            <h2>
              Ihr Weg zu <em>LF Detail.</em>
            </h2>
            <ol>
              <li>
                <h3>Wünsche festhalten</h3>
                <p>
                  Wählen Sie die Leistungen aus und beschreiben Sie, was Ihnen
                  an Ihrem Fahrzeug wichtig ist.
                </p>
              </li>
              <li>
                <h3>Umfang abstimmen</h3>
                <p>
                  Wir besprechen den Zustand, die passenden Verfahren und den
                  Aufwand mit Ihnen.
                </p>
              </li>
              <li>
                <h3>Fahrzeug übergeben</h3>
                <p>
                  Zum vereinbarten Termin bringen Sie Ihr Fahrzeug zu uns in die
                  Karlsruher Oststadt.
                </p>
              </li>
            </ol>
          </div>
          <figure>
            <Image
              unoptimized
              src={coupe}
              alt="Seitenansicht des Coupés mit cognacfarbenem Interieur"
            />
            <figcaption>
              <MapPin size={16} /> Karlsruhe · Oststadt
            </figcaption>
          </figure>
        </section>
        <section id="fragen" className={styles.faq}>
          <h2>
            Häufige <em>Fragen.</em>
          </h2>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <Plus size={20} />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <Inquiry selected={selected} toggle={toggle} />
      </main>
      <footer className={styles.footer}>
        <Logo />
        <span>
          Karlsruhe · Oststadt
          <br />
          <small>Konzept mit KI-generierten Bildern</small>
        </span>
        <Link href="/" prefetch={false}>
          Alle Apps <ArrowUpRight size={15} />
        </Link>
        <a href="#start">
          Nach oben <ArrowUp size={15} />
        </a>
      </footer>
    </div>
  );
}
