import { ArrowRight, Radio, ScanLine, Layers, Timer } from "lucide-react";
import { Workshop, Holger } from "./workshop";
import { Header } from "./header";
import { target } from "./engine";

export default function Entry() {
  return (
    <>
      <Header>
        <span className="code">Werk 07</span>
      </Header>
      <main className="intro">
        <article>
          <div className="code">
            <i className="lamp" /> Produktionsspiel · 5 Schichten
          </div>
          <h1>
            Lean <em>or</em>
            <br />
            Leave<span>.</span>
          </h1>
          <p>
            Der Chef will aus Werk 07 eine Padelhalle machen. Liefere bis
            Freitag <strong>{target} Rollen Slit Tapes</strong> und rette die
            Fabrik.
          </p>
          <a className="go" href="/lean-or-leave/spiel">
            Schicht übernehmen <ArrowRight />
          </a>
        </article>
        <div className="poster">
          <div className="poster-top">
            <span className="code">
              <Radio size={16} /> Werksfunk
            </span>
            <span className="code">Mo · 05:59</span>
          </div>
          <div className="speech">
            <Holger />
            <p>
              „Wenn du einen Mann mit einem Zollstock siehst, sag ihm, die Halle
              ist denkmalgeschützt.“<small>Holger · Instandhaltung</small>
            </p>
          </div>
          <Workshop id="intro" running />
          <div className="stripes" />
        </div>
        <section className="selling" aria-label="Spielablauf">
          <div>
            <ScanLine />
            <span>
              <strong>2 Fertigungslinien</strong>Vom Mischer bis zum Slitter
            </span>
          </div>
          <div>
            <Layers />
            <span>
              <strong>12 und 24 mm</strong>Neue Lose, neue Rüstzeiten
            </span>
          </div>
          <div>
            <Timer />
            <span>
              <strong>Mitten in der Schicht</strong>Der Funk ruft. Du
              entscheidest.
            </span>
          </div>
        </section>
      </main>
    </>
  );
}
