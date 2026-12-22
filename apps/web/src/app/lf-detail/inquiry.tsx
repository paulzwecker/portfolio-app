import { useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  Mail,
  MapPin,
  Phone,
} from "lucide-react";
import { appointment, callWorkshop, email, phone, services } from "./services";
import styles from "./studio.module.css";

export function Inquiry({
  selected,
  toggle,
}: {
  selected: string[];
  toggle: (id: string) => void;
}) {
  const [car, setCar] = useState("");
  const [notes, setNotes] = useState("");
  const [copied, setCopied] = useState("");
  const preview = useRef<HTMLDetailsElement>(null);
  const [manual, setManual] = useState(false);
  const names = services
    .filter((s) => selected.includes(s.id))
    .map((s) => s.name);
  const draft = [
    "Hallo LF Detail,",
    car.trim()
      ? "es geht um mein Fahrzeug (" + car.trim() + ")."
      : "ich interessiere mich für eine Fahrzeugaufbereitung.",
    names.length
      ? "Gewünschte Leistungen: " + names.join(", ") + "."
      : "Ich würde mich gerne zu den passenden Leistungen beraten lassen.",
    notes.trim(),
    "Könnten Sie mir bitte den Aufwand und einen möglichen Termin nennen? Vielen Dank!",
  ]
    .filter(Boolean)
    .join("\n");

  function showDraft() {
    setManual(true);
    if (preview.current) {
      preview.current.open = true;
      preview.current.scrollIntoView({ block: "center" });
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(draft);
      setManual(false);
    } catch {
      showDraft();
    }
  }

  // URLSearchParams escapes user input. Mail clients expect %20 for spaces.
  const message = new URLSearchParams({
    subject: "Anfrage zur Fahrzeugaufbereitung",
    body: draft.replaceAll("\n", "\r\n"),
  })
    .toString()
    .replaceAll("+", "%20");

  return (
    <section id="anfrage" className={styles.inquiry}>
      <div>
        <p className={styles.label}>Kontakt &amp; Anfahrt</p>
        <h2>
          Was braucht <em>Ihr Fahrzeug?</em>
        </h2>
        <p>
          Rufen Sie uns an oder wählen Sie im Terminformular Ihren Wunschtermin.
          Wir bestätigen ihn anschließend per E-Mail oder Telefon.
        </p>
        <div className={styles.direct}>
          <a
            className={styles.primary}
            href={appointment()}
            target="_blank"
            rel="noopener noreferrer"
          >
            Termin anfragen <ArrowUpRight size={18} />
          </a>
          <a href={callWorkshop}>
            <Phone size={17} />
            {phone}
          </a>
        </div>
        <div className={styles.visit}>
          <div>
            <MapPin size={19} />
            <div>
              <a
                href="https://www.google.com/maps/search/?api=1&query=Wolfartsweierer+Str.+42a,+76137+Karlsruhe"
                target="_blank"
                rel="noopener noreferrer"
              >
                Wolfartsweierer Str. 42a, 76137 Karlsruhe{" "}
                <ArrowUpRight size={15} />
              </a>
              <span>Zufahrt über die Einfahrt der BFT-Tankstelle.</span>
            </div>
          </div>
          <div>
            <Clock3 size={19} />
            <div>
              Mo–Fr 8–17 Uhr · Sa 8–14 Uhr
              <span>An Feiertagen, Heiligabend und Silvester geschlossen.</span>
            </div>
          </div>
        </div>
      </div>
      <div id="entwurf" className={styles.fields}>
        <div>
          <h3>Per E-Mail anfragen</h3>
          <p>
            Hier können Sie Ihre Auswahl aus der Tour ergänzen. Das separate
            Terminformular öffnet sich ohne diese Angaben.
          </p>
        </div>
        <fieldset>
          <legend>Gewünschte Leistungen</legend>
          <div>
            {services.map((service) => (
              <label key={service.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(service.id)}
                  onChange={() => toggle(service.id)}
                />
                {service.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          Fahrzeug
          <input
            value={car}
            onChange={(event) => setCar(event.target.value)}
            maxLength={100}
            placeholder="Marke, Modell und Baujahr"
          />
        </label>
        <label>
          Ihre Wünsche
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={3}
            maxLength={700}
            placeholder="Welche Stellen sollen wir uns genauer ansehen?"
          />
        </label>
        <details ref={preview}>
          <summary>
            Anfragetext ansehen <ChevronDown size={16} />
          </summary>
          <p>{draft}</p>
        </details>
        <div className={styles.actions}>
          <a
            className={styles.primary}
            href={"mailto:" + email + "?" + message}
          >
            E-Mail öffnen <Mail size={18} />
          </a>
          <button type="button" className={styles.outline} onClick={copy}>
            {copied === draft ? (
              <>
                Text kopiert <Check size={18} />
              </>
            ) : (
              <>
                Kopieren <Copy size={17} />
              </>
            )}
          </button>
        </div>
        <p role="status">
          {manual
            ? "Bitte markieren und kopieren Sie den Anfragetext oben."
            : copied === draft
              ? "Kopiert. Fügen Sie den Text in Ihre Nachricht an " +
                email +
                " ein."
              : "Sie senden die Nachricht an " +
                email +
                " selbst in Ihrer E-Mail-App."}
        </p>
      </div>
    </section>
  );
}
