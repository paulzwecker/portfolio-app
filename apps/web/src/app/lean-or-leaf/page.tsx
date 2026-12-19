import {
  ArrowRight,
  CalendarDays,
  PackageCheck,
  Smile,
  Wallet,
} from "lucide-react";
import { Workshop } from "./workshop";
import { Header } from "./header";
import { target } from "./engine";

export default function Entry() {
  return (
    <>
      <Header>
        <span className="serial">WERK 01</span>
      </Header>
      <main className="intro">
        <article>
          <div className="kicker">
            <CalendarDays size={16} /> Produktionsspiel · 5 Schichten
          </div>
          <h1>
            Lean or <em>Leaf</em>
          </h1>
          <p>
            Der Vertrieb hat {target} Pflanzsets versprochen. Die Presse
            quietscht. Und du hast gerade die Werkleitung übernommen.
          </p>
          <a className="go" href="/lean-or-leaf/spiel">
            Ins Werk <ArrowRight />
          </a>
        </article>
        <div className="postcard">
          <Workshop running />
          <div className="order">
            <strong>Auftrag Nr. 042</strong>
            <span>Abholung am Freitag</span>
          </div>
        </div>
        <section className="goals" aria-label="Wochenziele">
          <div>
            <PackageCheck />
            <section>
              <strong>{target} gute Sets</strong>
              <span>Bis Freitag verladen</span>
            </section>
          </div>
          <div>
            <Wallet />
            <section>
              <strong>1.500 € Startbudget</strong>
              <span>Am Ende mindestens 0 €</span>
            </section>
          </div>
          <div>
            <Smile />
            <section>
              <strong>Teamlaune ≥ 40</strong>
              <span>Von 100 Punkten am Freitag</span>
            </section>
          </div>
        </section>
      </main>
    </>
  );
}
