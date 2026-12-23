import { useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Navigation,
  Copy,
  Mail,
  MapPin,
  Phone,
} from "lucide-react";
import { appointment, callWorkshop, email, phone, services } from "./services";
import { offers, terms, type OfferId } from "./offers";
import { PhotoDraft } from "./photos";
import { address, directions } from "./visit";
import styles from "./studio.module.css";
import s from "./inquiry.module.css";

const empty = {
  name: "",
  contact: "",
  car: "",
  notes: "",
  company: "",
  count: "1",
  date: "",
  due: "",
};

function germanDate(value: string) {
  return value.split("-").reverse().join(".");
}

export function Inquiry({
  compact,
  selected,
  toggle,
  offer,
  choose,
}: {
  compact: boolean;
  selected: string[];
  toggle: (id: string) => void;
  offer: OfferId;
  choose: (value: OfferId) => void;
}) {
  const [values, setValues] = useState(empty);
  const [hasPhotos, setHasPhotos] = useState(false);
  const [business, setBusiness] = useState(false);
  const [copied, setCopied] = useState("");
  const preview = useRef<HTMLDetailsElement>(null);
  const [manual, setManual] = useState(false);
  const { name, contact, car, notes, company, count, date, due } = values;
  function field(key: keyof typeof empty) {
    return {
      value: values[key],
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        const value = event.currentTarget.value;
        setValues((current) => ({ ...current, [key]: value }));
      },
    };
  }
  const plan = offers[offer];
  const leasing = offer === "leasing";
  const names = services
    .filter((s) => selected.includes(s.id))
    .map((s) => s.name);
  const draft = [
    "Hallo Luca und Felix,",
    "ich möchte eine unverbindliche Anfrage stellen.",
    "Anliegen: " + plan.title,
    plan.packageName &&
      plan.packageName !== plan.title &&
      "Paket: " + plan.packageName,
    names.length > 0 && "Gewünschte Leistungen: " + names.join(", "),
    business && company.trim() && "Unternehmen: " + company.trim(),
    business && count && "Anzahl der Fahrzeuge: " + count,
    car.trim() && "Fahrzeug: " + car.trim(),
    date && "Wunschtermin: " + germanDate(date),
    leasing && due && "Rückgabetermin: " + germanDate(due),
    notes.trim(),
    "Bitte nennen Sie mir den Aufwand und einen möglichen Termin. Vielen Dank!",
    name.trim(),
    contact.trim() && "Kontakt: " + contact.trim(),
  ]
    .filter(Boolean)
    .join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(draft);
      setManual(false);
    } catch {
      setManual(true);
      if (preview.current) {
        preview.current.open = true;
        preview.current.scrollIntoView({ block: "center" });
      }
    }
  }

  // Never add customer data to an external booking URL.
  const message = new URLSearchParams({
    subject: "Anfrage zur Fahrzeugaufbereitung",
    body: draft.replaceAll("\n", "\r\n"),
  })
    .toString()
    .replaceAll("+", "%20");
  const mailto = "mailto:" + email + "?" + message;

  const vehicleFields = (
    <>
      <div className={s.row}>
        <label>
          Fahrzeug
          <input
            {...field("car")}
            maxLength={100}
            placeholder={
              business ? "Modelle, falls bekannt" : "Marke, Modell und Baujahr"
            }
          />
        </label>
        <label>
          Wunschtermin
          <input
            type="date"
            {...field("date")}
            max={leasing && due ? due : undefined}
          />
        </label>
        {leasing && (
          <label>
            Rückgabetermin
            <input type="date" {...field("due")} min={date || undefined} />
          </label>
        )}
      </div>
      <details className={s.services} open={selected.length > 0 || undefined}>
        <summary>
          Gewünschte Leistungen {names.length > 0 && "(" + names.length + ")"}
          <ChevronDown size={17} />
        </summary>
        <fieldset>
          <legend className="sr-only">Gewünschte Leistungen</legend>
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
      </details>
      <label>
        Ihre Wünsche
        <textarea
          {...field("notes")}
          rows={2}
          maxLength={700}
          placeholder={
            offer === "klassiker"
              ? "Wo möchten Sie die Patina erhalten?"
              : leasing
                ? "Was ist bei der Rückgabe zu beachten?"
                : "Besonderheiten wie Folierung, Tieferlegung oder empfindliche Stellen …"
          }
        />
      </label>
    </>
  );

  return (
    <section id="anfrage" className={styles.inquiry}>
      {compact ? (
        <div className={s.contact}>
          <p className={styles.label}>Kontakt</p>
          <a href={callWorkshop}>
            <Phone size={16} />
            {phone}
          </a>
        </div>
      ) : (
        <div>
          <p className={styles.label}>Kontakt &amp; Anfahrt</p>
          <h2>
            Was braucht <em>Ihr Fahrzeug?</em>
          </h2>
          <p>
            Wir besprechen mit Ihnen, welche Arbeiten sich lohnen. Den Preis
            erfahren Sie vor Beginn. Sie möchten uns Ihr Fahrzeug persönlich
            zeigen? Für die kostenlose Bewertung in Karlsruhe nehmen wir uns 20
            Minuten Zeit.
          </p>
          <div className={styles.direct}>
            <a className={styles.primary} href="#entwurf">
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
                <a href="#anfahrt">
                  {address} <ArrowUpRight size={15} />
                </a>
                <span>Öffnungszeiten und Karte ansehen</span>
              </div>
            </div>
            <div>
              <Navigation size={19} />
              <a href={directions} target="_blank" rel="noopener noreferrer">
                Route in Google Maps starten <ArrowUpRight size={15} />
              </a>
            </div>
          </div>
        </div>
      )}
      <form
        id="entwurf"
        tabIndex={-1}
        aria-labelledby="anfrage-heading"
        className={styles.fields}
        onSubmit={(event) => {
          event.preventDefault();
          if (!hasPhotos) window.location.href = mailto;
        }}
      >
        <div className={s.intro}>
          {compact ? (
            <h2 id="anfrage-heading">
              Ihre <em>Anfrage.</em>
            </h2>
          ) : (
            <>
              <h3 id="anfrage-heading">
                Ihre <em>Anfrage</em>
              </h3>
              <span>Unverbindlich</span>
            </>
          )}
        </div>
        <div className={s.plan}>
          <label>
            <select
              aria-label="Anliegen"
              value={offer}
              onChange={(event) => choose(event.target.value as OfferId)}
            >
              {Object.entries(offers).map(([id, item]) => (
                <option key={id} value={id}>
                  {item.title}
                </option>
              ))}
            </select>
            <ChevronDown size={18} />
          </label>
          <div aria-live="polite">
            {plan.price && <strong>{terms(offer)}</strong>}
            <span>{plan.description}</span>
          </div>
        </div>
        <div className={s.hint}>
          Name und Kontakt genügen. <a href="#online">Ohne E-Mail-App</a>
        </div>
        <div className={s.row}>
          <label>
            Name
            <input
              {...field("name")}
              autoComplete="name"
              required
              maxLength={80}
              pattern=".*\S.*"
              placeholder="Vor- und Nachname"
            />
          </label>
          <label>
            Telefon oder E-Mail
            <input
              {...field("contact")}
              required
              maxLength={120}
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Für unsere Antwort"
              pattern={String.raw`(?:[^\s@]+@[^\s@]+\.[^\s@]+|(?=(?:\D*\d){5})[\d\s\+\(\)\.\/\-]+)`}
              title="Bitte eine E-Mail-Adresse oder Telefonnummer angeben."
            />
          </label>
        </div>
        <label className={s.business}>
          <input
            type="checkbox"
            checked={business}
            onChange={(event) => setBusiness(event.target.checked)}
          />
          Firma oder mehrere Fahrzeuge
        </label>
        {business && (
          <div className={s.row}>
            <label>
              Unternehmen
              <input
                {...field("company")}
                autoComplete="organization"
                maxLength={100}
                placeholder="Optional"
              />
            </label>
            <label>
              Anzahl der Fahrzeuge
              <input
                {...field("count")}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                required
              />
            </label>
          </div>
        )}
        {(!compact || leasing) && vehicleFields}
        <div className={s.tools}>
          {compact && !leasing && (
            <details
              className={s.vehicle}
              open={selected.length > 0 || undefined}
            >
              <summary>
                Fahrzeug &amp; Wünsche <ChevronDown size={16} />
              </summary>
              <div>{vehicleFields}</div>
            </details>
          )}
          <PhotoDraft draft={draft} onSelection={setHasPhotos} />
          <details ref={preview} className={s.preview}>
            <summary>
              Anfragetext ansehen <ChevronDown size={16} />
            </summary>
            <p>{draft}</p>
          </details>
        </div>
        <div className={styles.actions}>
          <a
            className={styles.primary}
            href={mailto}
            onClick={(event) => {
              if (!event.currentTarget.closest("form")?.reportValidity())
                event.preventDefault();
            }}
          >
            {hasPhotos ? "Ohne Fotos öffnen" : "E-Mail öffnen"}{" "}
            <Mail size={18} />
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
          {hasPhotos &&
            "Ihre Fotos sind nur im gespeicherten Entwurf enthalten. "}
          {manual
            ? "Bitte markieren und kopieren Sie den Anfragetext oben."
            : copied === draft
              ? "Kopiert. Fügen Sie den Text in Ihre Nachricht an " +
                email +
                " ein."
              : "Sie senden die Anfrage selbst in Ihrer E-Mail-App."}
        </p>
        <div className={s.alternative} id="online">
          <a
            href={appointment(plan.packageName)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ohne E-Mail-App zum Terminformular <ArrowUpRight size={15} />
          </a>
          <span>
            {plan.packageName && "Das Paket ist dort vorausgewählt. "}
            Kopieren Sie den Anfragetext in „Nachricht hinzufügen“.
          </span>
        </div>
      </form>
    </section>
  );
}
