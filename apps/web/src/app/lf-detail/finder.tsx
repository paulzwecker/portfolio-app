import Image from "next/image";
import {
  ArrowRight,
  CarFront,
  KeyRound,
  ShieldCheck,
  Gauge,
  X,
} from "lucide-react";
import leather from "./images/lst-leder-detail.webp";
import finish from "./images/lst-aussen-detail.webp";
import wash from "./images/lf-ueber-uns.webp";
import cabin from "./images/lf-galerie-cockpit.webp";
import { type OfferId, offers, terms } from "./offers";
import styles from "./studio.module.css";
import s from "./finder.module.css";

const paths = [
  {
    id: "pflege",
    icon: ShieldCheck,
    image: finish,
    note: "Lackpflege auch bei Umbauten",
  },
  {
    id: "klassiker",
    icon: Gauge,
    image: leather,
    note: "Oldtimer gemeinsam begutachten",
  },
  {
    id: "verkauf",
    icon: KeyRound,
    image: wash,
    note: "Basisreinigung für innen & außen",
  },
  {
    id: "leasing",
    icon: CarFront,
    image: cabin,
    note: "Einzelfahrzeug oder Fuhrpark",
  },
] as const;

export function Finder({
  dialog,
  choose,
  quick,
}: {
  quick: boolean;
  dialog: React.RefObject<HTMLDialogElement | null>;
  choose: (id: OfferId) => void;
}) {
  function close() {
    dialog.current?.close();
  }
  return (
    <dialog
      ref={dialog}
      className={s.finder}
      aria-labelledby="finder-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className={s.panel}>
        <button
          type="button"
          className={s.close}
          aria-label="Angebote schließen"
          onClick={close}
        >
          <X size={21} />
        </button>
        <div className={s.intro}>
          <p className={styles.label}>Angebote &amp; Preise</p>
          <h2 id="finder-title">
            Was haben <br />
            Sie <em>vor?</em>
          </h2>
          <p>
            Wählen Sie Ihr Anliegen. Wir übernehmen die passende Leistung in
            Ihre Anfrage.
          </p>
          <p>Beispielbilder · Preise inkl. MwSt.</p>
        </div>
        {quick && (
          <a className={s.servicesLink} href="#leistungen" onClick={close}>
            Einzelne Leistungen und Preise <ArrowRight size={16} />
          </a>
        )}
        <div className={s.list}>
          {paths.map(({ id, icon: Icon, image, note }) => (
            <a
              key={id}
              href="#entwurf"
              onClick={() => {
                close();
                choose(id);
              }}
            >
              <span className={s.thumb}>
                <Image unoptimized src={image} alt="" />
              </span>
              <Icon size={22} />
              <span className={s.copy}>
                <strong>{offers[id].title}</strong>
                <span>{note}</span>
                <span className={s.cost}>{terms(id)}</span>
              </span>
              <ArrowRight size={20} />
            </a>
          ))}
        </div>
        <p className={s.footnote}>Alle Preise inkl. MwSt.</p>
      </div>
    </dialog>
  );
}
