import { ArrowRight, Radio, ScanLine, Layers, Timer } from "lucide-react";
import { Workshop, Holger } from "./workshop";
import { Header } from "./header";
import { linkPreview } from "@/lib/app-metadata";
import "./visitor.css";

export const metadata = linkPreview(
  "lean-or-leave",
  "Lean or Leave · Rette Werk 07",
  "Zwei Linien, drei Aufträge und 21 Schichten. Schaffst du es, pünktlich zu liefern, bevor der Chef aus der Fabrik eine Padelhalle macht?",
);

export default function Entry() {
  return (
    <div className="ll-game">
      <Header>
        <a className="ll-build" href="/lean-or-leave/site-builder">
          <Layers size={18} /> Site Builder
        </a>
      </Header>
      <main className="intro">
        <article>
          <div className="code">
            <i className="lamp" /> Prepreg · 21 Schichten
          </div>
          <h1>
            Lean <em>or</em>
            <br />
            Leave<span>.</span>
          </h1>
          <p>
            Der Chef will aus Werk 07 eine Padelhalle machen. Liefere in sieben
            Tagen <strong>drei Aufträge Slit Tapes</strong> und rette die
            Fabrik.
          </p>
          <a className="go" href="/lean-or-leave/spiel">
            Werk übernehmen <ArrowRight />
          </a>
          <a className="ll-visitor" href="/lean-or-leave/beispiel">
            <span>
              Das Werk · Beispielwerk testen
              <small>Besucherzugang ohne Anmeldung</small>
            </span>
            <ArrowRight size={20} />
          </a>
          <a className="ll-week" href="/lean-or-leave/site-builder#werkwoche">
            <Layers size={17} /> Werkswoche simulieren <ArrowRight size={16} />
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
              <strong>8 Maschinen</strong>Vom Mischer bis zum Slitter
            </span>
          </div>
          <div>
            <Layers />
            <span>
              <strong>Kühlkette & Labor</strong>Behalte die Outlife im Blick
            </span>
          </div>
          <div>
            <Timer />
            <span>
              <strong>Drei Schichten pro Tag</strong>Der Funk ruft. Du
              entscheidest.
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
