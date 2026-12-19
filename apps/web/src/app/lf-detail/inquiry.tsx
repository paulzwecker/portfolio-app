import { useRef, useState } from "react";
import { Check, ChevronDown, Copy, Share2 } from "lucide-react";
import { services } from "./services";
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

  async function share() {
    if (!navigator.share) {
      showDraft();
      return;
    }
    try {
      await navigator.share({ text: draft });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) showDraft();
    }
  }

  return (
    <section id="anfrage" className={styles.inquiry}>
      <div>
        <p className={styles.label}>Ihre Anfrage</p>
        <h2>
          Was braucht <em>Ihr Fahrzeug?</em>
        </h2>
        <p>
          Stellen Sie Ihre Anfrage zusammen und teilen Sie den Text mit LF
          Detail. Ihre Angaben bleiben bis dahin auf diesem Gerät.
        </p>
      </div>
      <div className={styles.fields}>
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
          <button type="button" className={styles.primary} onClick={copy}>
            {copied === draft ? (
              <>
                Text kopiert <Check size={18} />
              </>
            ) : (
              <>
                Anfrage kopieren <Copy size={17} />
              </>
            )}
          </button>
          <button type="button" className={styles.outline} onClick={share}>
            Teilen <Share2 size={17} />
          </button>
        </div>
        <p role="status">
          {manual
            ? "Bitte markieren und kopieren Sie den Anfragetext oben."
            : copied === draft
              ? "Kopiert. Fügen Sie den Text in Ihre Nachricht an LF Detail ein."
              : "Der Text wird hier vorbereitet. Es erfolgt kein automatischer Versand."}
        </p>
      </div>
    </section>
  );
}
