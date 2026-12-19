import { useEffect, useRef, useState } from "react";
import {
  Camera,
  ImagePlus,
  LoaderCircle,
  ScanLine,
  Sprout,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Assessment, PlantImage, Sheet, TaskIcon } from "./common";
import { analyze, compress } from "./photos";
import {
  add,
  due,
  kinds,
  last,
  period,
  relative,
  suggestedPlan,
  task,
} from "./plan";
import type { Analysis, Kind, Plant } from "./types";

export type EditorMode = "add" | "edit" | "photo";

function emptyPlant(today: string): Plant {
  return {
    id: crypto.randomUUID(),
    name: "",
    species: "",
    room: "",
    waterDays: 7,
    feedDays: 56,
    feedPaused: false,
    waterDue: today,
    feedDue: add(today, 56),
    events: [],
    photos: [],
  };
}

function Schedule({
  plant,
  kind,
  today,
}: {
  plant: Plant;
  kind: Kind;
  today: string;
}) {
  const water = kind === "water";
  const [date, setDate] = useState(due(plant, kind));
  const [paused, setPaused] = useState(!water && plant.feedPaused);
  const prior = last(plant, kind);
  return (
    <fieldset className="space-y-3 rounded-2xl border p-4">
      <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
        <TaskIcon kind={kind} />
        {water ? "Gießen mit Wasser" : "Trockendünger"}
      </legend>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
        <label>
          Alle … Tage
          <input
            name={kind + "Days"}
            type="number"
            inputMode="numeric"
            min={water ? 1 : 7}
            max={water ? 90 : 365}
            required
            defaultValue={period(plant, kind)}
            onChange={(event) => {
              const days = event.target.valueAsNumber;
              if (
                event.target.validity.valid &&
                (prior?.result === "done" || (!prior && !water))
              ) {
                const updated = add(prior?.date ?? today, days);
                setDate(updated < today ? today : updated);
              }
            }}
          />
        </label>
        <label>
          Nächste Prüfung
          <input
            type="date"
            name={kind + "Due"}
            min={prior ? add(prior.date, 1) : "1900-01-01"}
            max="2100-12-31"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>
      <p className="bw-hint">
        {water
          ? "Vor dem Gießen die Erde prüfen."
          : "Prüfabstand und Menge laut Packung wählen. Nur bei aktivem Wachstum düngen."}
      </p>
      {!water && (
        <label className="bw-check">
          <input
            name="paused"
            type="checkbox"
            checked={paused}
            onChange={(e) => setPaused(e.target.checked)}
          />
          Düngen pausieren
        </label>
      )}
    </fieldset>
  );
}

export function Editor({
  mode,
  existing,
  today,
  save,
  close,
  error,
  saving,
  remove,
}: {
  mode: EditorMode;
  existing?: Plant;
  today: string;
  save: (plant: Plant) => void;
  close: () => void;
  error: string;
  saving: boolean;
  remove: () => void;
}) {
  const [plant] = useState(() => existing ?? emptyPlant(today));
  const [image, setImage] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"photo" | "analysis" | null>(null);
  const [manual, setManual] = useState(mode === "edit");
  const [accept, setAccept] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const before = plant.photos.at(-1);
  const follow = mode === "photo";
  const showForm = manual || analysis !== null;
  const suggestion = analysis ? suggestedPlan(plant, analysis, today) : plant;
  const changes = kinds.filter(
    (k) => period(plant, k) !== period(suggestion, k),
  );

  async function choose(file?: File) {
    if (!file || busy) return;
    setBusy("photo");
    setMessage("");
    try {
      setImage(await compress(file));
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function identify() {
    const request = new AbortController();
    controller.current = request;
    setBusy("analysis");
    setMessage("");
    try {
      const result = await analyze(image, plant, today, request.signal);
      if (!request.signal.aborted) setAnalysis(result);
    } catch {
      if (!request.signal.aborted)
        setMessage(
          "Die Bildanalyse ist gerade nicht verfügbar. Versuche es erneut oder speichere das Foto ohne Analyse.",
        );
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet
      title={
        {
          add: "Pflanze hinzufügen",
          edit: "Pflegeplan bearbeiten",
          photo: "Verlaufsfoto hinzufügen",
        }[mode]
      }
      close={close}
      error={error}
    >
      <form
        className="bw-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || saving || !showForm || (follow && !image)) return;
          const data = new FormData(event.currentTarget);
          const get = (name: string) => String(data.get(name) ?? "").trim();
          const update = follow
            ? { ...(accept ? suggestion : plant) }
            : {
                ...plant,
                name: get("name"),
                species: get("species"),
                room: get("room"),
                waterDays: Number(get("waterDays")),
                feedDays: Number(get("feedDays")),
                waterDue: get("waterDue"),
                feedDue: get("feedDue"),
                feedPaused: data.has("paused"),
              };
          if (!update.name) {
            setMessage("Bitte gib deiner Pflanze einen Namen.");
            return;
          }
          if (image)
            update.photos = [
              ...plant.photos,
              {
                id: crypto.randomUUID(),
                date: today,
                image,
                analysis,
                note: get("note"),
              },
            ];
          save(update);
        }}
      >
        {mode !== "edit" && (
          <>
            {follow && (
              <p className="text-sm">
                <strong>{plant.name}</strong> · Wähle möglichst dieselbe
                Perspektive und ähnliches Licht.
              </p>
            )}
            {!manual && !image && (
              <>
                <input
                  hidden
                  ref={camera}
                  aria-label="Kamerafoto"
                  type="file"
                  capture="environment"
                  accept="image/*"
                  onChange={(e) => {
                    void choose(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <input
                  hidden
                  ref={gallery}
                  aria-label="Galeriefoto"
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    void choose(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <div className="rounded-2xl border border-dashed border-primary/40 bg-accent/50 p-5 text-center">
                  <ScanLine className="mx-auto mb-2 size-9 text-primary" />
                  <h3 className="text-lg font-semibold">
                    {follow ? "Veränderungen festhalten" : "Per Foto bestimmen"}
                  </h3>
                  <p className="bw-hint mt-1 mb-5">
                    {follow
                      ? "Zeige die ganze Pflanze oder auffällige Blattstellen."
                      : "Zeige die ganze Pflanze bei Tageslicht. Du kannst die Art und den Plan vor dem Speichern anpassen."}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button
                      type="button"
                      disabled={!!busy}
                      onClick={() => camera.current?.click()}
                    >
                      <Camera />
                      Foto aufnehmen
                    </Button>
                    <Button
                      type="button"
                      disabled={!!busy}
                      variant="outline"
                      onClick={() => gallery.current?.click()}
                    >
                      <ImagePlus />
                      Aus Galerie
                    </Button>
                  </div>
                </div>
                {!follow && (
                  <Button
                    type="button"
                    disabled={!!busy}
                    variant="ghost"
                    onClick={() => {
                      setManual(true);
                      setMessage("");
                    }}
                  >
                    <Sprout />
                    Ohne Foto anlegen
                  </Button>
                )}
              </>
            )}
            {image && (
              <>
                <div className="flex gap-2">
                  {before && (
                    <figure className="min-w-0 flex-1">
                      <PlantImage
                        className="h-44 w-full rounded-xl bg-muted object-contain"
                        src={before.image}
                        alt="Letzte Aufnahme"
                      />
                      <figcaption className="bw-hint mt-1">
                        Vorher · {relative(before.date, today)}
                      </figcaption>
                    </figure>
                  )}
                  <figure className="min-w-0 flex-1">
                    <PlantImage
                      className="h-44 w-full rounded-xl bg-muted object-contain"
                      src={image}
                      alt="Neues Foto"
                    />
                    <figcaption className="bw-hint mt-1 flex items-center justify-between">
                      Heute
                      {!busy && !showForm && (
                        <button
                          type="button"
                          className="text-primary underline"
                          onClick={() => {
                            setImage("");
                            setMessage("");
                          }}
                        >
                          Neu wählen
                        </button>
                      )}
                    </figcaption>
                  </figure>
                </div>
                {!showForm && (
                  <>
                    <p className="bw-hint">
                      Für die Analyse gehen{" "}
                      {before
                        ? "beide verkleinerten Fotos"
                        : "das verkleinerte Foto"}
                      , Pflanzenart und Plandaten an OpenAI. Name, Raum und
                      Notiz bleiben im Browser.
                    </p>
                    <Button type="button" disabled={!!busy} onClick={identify}>
                      {busy ? (
                        <LoaderCircle className="animate-spin" />
                      ) : (
                        <ScanLine />
                      )}
                      {busy
                        ? "Fotos werden geprüft …"
                        : before
                          ? "Fotos vergleichen"
                          : follow
                            ? "Gesundheit prüfen"
                            : "Pflanze erkennen"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        controller.current?.abort();
                        setMessage("");
                        setManual(true);
                      }}
                    >
                      Ohne Analyse fortfahren
                    </Button>
                  </>
                )}
                {analysis && (
                  <>
                    <Assessment analysis={analysis} />
                    <div className="space-y-2 border-l-2 border-primary pl-3 text-sm">
                      <p className="font-semibold">
                        {changes.length
                          ? "Vorschlag für den Pflegeplan"
                          : "Hinweis zum Pflegeplan"}
                      </p>
                      <p>{analysis.reason}</p>
                      {changes.map((k) => (
                        <p key={k}>
                          {task[k]} prüfen ·{" "}
                          {follow ? `${period(plant, k)} → ` : ""}
                          {period(suggestion, k)} Tage
                          {follow
                            ? ` · ${relative(due(suggestion, k), today)}`
                            : ""}
                        </p>
                      ))}
                      {follow && changes.length > 0 && (
                        <label className="bw-check">
                          <input
                            type="checkbox"
                            checked={accept}
                            onChange={(e) => setAccept(e.target.checked)}
                          />
                          Plan beim Speichern anpassen
                        </label>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}
        {showForm && (
          <>
            {!follow && (
              <>
                <label>
                  Name
                  <input
                    name="name"
                    required
                    maxLength={80}
                    pattern=".*\S.*"
                    placeholder="z. B. Monstera am Fenster"
                    defaultValue={
                      existing?.name ?? analysis?.species.slice(0, 80) ?? ""
                    }
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label>
                    Pflanzenart
                    <input
                      name="species"
                      maxLength={100}
                      defaultValue={
                        existing?.species ?? analysis?.species ?? ""
                      }
                      placeholder="Optional"
                    />
                  </label>
                  <label>
                    Standort
                    <input
                      name="room"
                      maxLength={100}
                      defaultValue={plant.room}
                      placeholder="Wohnzimmer"
                    />
                  </label>
                </div>
                {kinds.map((kind) => (
                  <Schedule
                    key={kind}
                    kind={kind}
                    plant={suggestion}
                    today={today}
                  />
                ))}
              </>
            )}
            {image && (
              <label>
                Notiz zum Foto
                <textarea
                  name="note"
                  maxLength={500}
                  rows={2}
                  placeholder="Was ist dir aufgefallen?"
                />
              </label>
            )}
            {mode === "edit" && (
              <Button
                type="button"
                variant="ghost"
                className="text-negative"
                onClick={remove}
                disabled={saving}
              >
                <Trash2 />
                Pflanze löschen
              </Button>
            )}
          </>
        )}
        {message && (
          <p role="alert" className="text-sm text-warning">
            {message}
          </p>
        )}
        {showForm && (
          <div className="bw-submit">
            <Button type="submit" className="w-full" disabled={saving}>
              {saving
                ? "Speichert …"
                : follow
                  ? accept
                    ? "Foto und Plan speichern"
                    : "Foto speichern"
                  : mode === "edit"
                    ? "Änderungen speichern"
                    : "Pflanze speichern"}
            </Button>
          </div>
        )}
      </form>
    </Sheet>
  );
}
