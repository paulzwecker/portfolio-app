import { useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Camera,
  ChevronRight,
  History,
  Leaf,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Assessment, PlantImage, Sheet, TaskIcon, Warning } from "./common";
import { CareRow, Timeliness, type Actions } from "./calendar";
import {
  due,
  format,
  kinds,
  label,
  last,
  latestFinding,
  period,
  relative,
  upcoming,
} from "./plan";
import type { Photo, Plant } from "./types";

export function Collection({
  plants,
  actions,
}: {
  plants: Plant[];
  actions: Actions;
}) {
  const [query, setQuery] = useState("");
  const filtered = plants
    .filter((p) =>
      [p.name, p.room, p.species]
        .join(" ")
        .toLocaleLowerCase("de")
        .includes(query.trim().toLocaleLowerCase("de")),
    )
    .sort((a, b) => upcoming(a).localeCompare(upcoming(b)));
  return (
    <>
      {plants.length > 3 && (
        <label className="mb-5 flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-muted-foreground">
          <Search size={18} />
          <input
            aria-label="Pflanzen durchsuchen"
            type="search"
            className="min-w-0 flex-1 text-foreground"
            placeholder="Name, Art oder Standort"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((p) => {
          const photo = p.photos.at(-1);
          return (
            <button
              key={p.id}
              onClick={() => actions.view(p)}
              className="bw-card overflow-hidden text-left transition hover:border-primary"
            >
              {photo ? (
                <PlantImage
                  src={photo.image}
                  alt=""
                  className="h-40 w-full object-cover"
                />
              ) : (
                <span className="grid h-40 place-items-center bg-accent text-primary">
                  <Leaf size={52} strokeWidth={1.4} />
                </span>
              )}
              <span className="block p-5">
                <span className="flex items-center justify-between gap-3 text-lg font-semibold">
                  {p.name}
                  <ArrowUpRight size={18} className="shrink-0" />
                </span>
                <span className="block text-sm text-muted-foreground">
                  {[p.species !== p.name && p.species, p.room]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <Warning plant={p} />
                <span className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  {kinds.map((k) => (
                    <span className="flex items-center gap-2" key={k}>
                      <TaskIcon kind={k} />
                      <span className="sr-only">
                        {k === "water" ? "Gießen" : "Düngen"}
                      </span>
                      {k === "feed" && p.feedPaused
                        ? "Pausiert"
                        : relative(due(p, k), actions.today)}
                    </span>
                  ))}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {filtered.length === 0 && (
        <p className="text-sm">Keine Pflanze gefunden.</p>
      )}
    </>
  );
}

export function Log({
  inspect,
  plants,
  actions,
}: {
  plants: Plant[];
  actions: Actions;
  inspect: (photo: Photo) => void;
}) {
  const { today } = actions;
  const rows = plants
    .flatMap((plant) => [
      ...plant.events.map((event) => ({
        plant,
        date: event.date,
        kind: event.kind,
        text: label(event),
        detail:
          event.result === "done"
            ? event.kind === "water"
              ? "Wasser"
              : "Trockendünger"
            : "Kontrolle",
      })),
      ...plant.photos.map((photo) => ({
        plant,
        date: photo.date,
        photo,
        text: photo.analysis ? "Foto mit Analyse" : "Foto",
        detail: photo.note,
      })),
    ])
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="bw-columns">
      <div>
        <Timeliness plants={plants} today={today} />
      </div>
      <div className="bw-card px-5 py-3">
        {!rows.length && (
          <p className="bw-hint py-6">
            Hier erscheinen deine Fotos und abgehakten Termine.
          </p>
        )}
        {rows.map((entry, i) => (
          <button
            key={i}
            className="flex w-full items-center gap-3 py-4 text-left text-sm not-last:border-b hover:text-primary"
            onClick={() => {
              actions.view(entry.plant);
              if ("photo" in entry) inspect(entry.photo);
            }}
          >
            {"photo" in entry ? (
              <PlantImage
                src={entry.photo.image}
                alt=""
                className="size-12 shrink-0 rounded-2xl object-cover"
              />
            ) : (
              <TaskIcon kind={entry.kind} />
            )}
            <span className="min-w-0 flex-1">
              <strong>{entry.plant.name}</strong>
              <span className="block text-muted-foreground">
                {entry.text}
                {entry.detail ? " · " + entry.detail : ""}
              </span>
            </span>
            <span className="text-xs text-muted-foreground">
              {relative(entry.date, today)}
            </span>
            <ChevronRight size={15} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function PlantDetail({
  plant: p,
  actions,
  back,
  edit,
  photo,
  inspect,
}: {
  plant: Plant;
  actions: Actions;
  back: () => void;
  edit: () => void;
  photo: () => void;
  inspect: (photo: Photo) => void;
}) {
  const { today } = actions;
  const latest = p.photos.at(-1);
  const analysis = p.photos.findLast((f) => f.analysis);
  const finding = latestFinding(p);
  const history = p.events.filter(
    (e) => e.date !== today || (p.feedPaused && e.kind === "feed"),
  );
  return (
    <>
      <button
        className="mb-4 flex min-h-9 items-center gap-2 text-sm font-medium text-primary"
        onClick={back}
      >
        <ArrowLeft size={16} />
        Zurück
      </button>
      <div className="bw-heading">
        <div>
          <h1>{p.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {[p.species !== p.name && p.species, p.room]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={edit}>
            <Pencil />
            Pflegeplan
          </Button>
          <Button onClick={photo}>
            <Camera />
            Neues Foto
          </Button>
        </div>
      </div>
      <div className="bw-columns">
        <div className="space-y-4">
          <section className="bw-card p-5">
            <h2 className="mb-3 text-lg font-semibold">Pflege</h2>
            {kinds.map((kind) => {
              const event = last(p, kind);
              const done = last(p, kind, true);
              const paused = kind === "feed" && p.feedPaused;
              return (
                <div key={kind} className="not-last:mb-5">
                  <p className="bw-hint">
                    {kind === "water" ? "Wasser" : "Trockendünger"} ·{" "}
                    {paused ? "Pausiert" : "Alle " + period(p, kind) + " Tage"}
                    {done && " · Zuletzt " + relative(done.date, today)}
                  </p>
                  {!paused && (
                    <CareRow
                      item={{
                        plant: p,
                        kind,
                        date: due(p, kind),
                        event: event?.date === today ? event : undefined,
                      }}
                      actions={actions}
                      detail
                    />
                  )}
                </div>
              );
            })}
            <p className="bw-hint">
              Nur bei Bedarf gießen. „Noch feucht“ verschiebt die Prüfung auf
              morgen. Dünger nach Packungsangabe verwenden.
            </p>
          </section>
          {history.length > 0 && (
            <section className="bw-card p-5">
              <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold">
                <History size={18} />
                Pflegeverlauf
              </h2>
              {history.toReversed().map((e) => (
                <CareRow
                  key={e.date + e.kind}
                  item={{ plant: p, kind: e.kind, date: e.date, event: e }}
                  actions={actions}
                  detail
                />
              ))}
            </section>
          )}
        </div>
        <div className="space-y-4">
          <section className="bw-card p-5">
            <h2 className="mb-4 text-lg font-semibold">Fototagebuch</h2>
            {latest ? (
              <button
                className="mb-2 block w-full"
                onClick={() => inspect(latest)}
              >
                <PlantImage
                  src={latest.image}
                  alt="Aktuelles Foto öffnen"
                  className="h-56 w-full rounded-xl bg-muted object-contain"
                />
              </button>
            ) : (
              <button
                className="mb-2 flex w-full flex-col items-center gap-2 rounded-xl bg-accent px-4 py-7 text-sm font-medium text-accent-foreground"
                onClick={photo}
              >
                <Camera />
                Erstes Foto aufnehmen
              </button>
            )}
            {latest && (
              <p className="bw-hint">
                {relative(latest.date, today)}{" "}
                {latest.note && " · " + latest.note}
              </p>
            )}
            {analysis?.analysis && (
              <div className="mt-4">
                <p className="bw-eyebrow mb-2">
                  Letzte Analyse · {relative(analysis.date, today)}
                </p>
                <Assessment analysis={analysis.analysis} />
              </div>
            )}
            {finding?.analysis &&
              finding !== analysis &&
              ["urgent", "watch"].includes(finding.analysis.concern) && (
                <div className="mt-4">
                  <p className="bw-eyebrow mb-2">
                    Früherer Hinweis · {relative(finding.date, today)}
                  </p>
                  <Assessment analysis={finding.analysis} />
                </div>
              )}
            {p.photos.length > 1 && (
              <div className="mt-4 grid grid-cols-3 gap-3">
                {p.photos.toReversed().map((f) => (
                  <button
                    key={f.id}
                    onClick={() => inspect(f)}
                    className="text-xs text-muted-foreground"
                  >
                    <PlantImage
                      src={f.image}
                      alt="Foto öffnen"
                      className="mb-1 aspect-square h-auto w-full rounded-xl object-cover"
                    />
                    {relative(f.date, today)}
                  </button>
                ))}
              </div>
            )}
            {latest && (
              <Button variant="outline" className="mt-4 w-full" onClick={photo}>
                <Camera />
                Verlaufsfoto hinzufügen
              </Button>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

export function PhotoSheet({
  photo,
  previous,
  close,
  remove,
  saving,
  error,
}: {
  photo: Photo;
  previous?: Photo;
  close: () => void;
  remove: () => void;
  saving: boolean;
  error: string;
}) {
  const [confirm, setConfirm] = useState(false);
  const [compare, setCompare] = useState(false);
  return (
    <Sheet title="Fototagebuch" close={close} error={error}>
      <div className="space-y-4 p-5">
        {previous && (
          <Button variant="outline" onClick={() => setCompare(!compare)}>
            {compare ? "Einzelansicht" : "Mit vorherigem Foto vergleichen"}
          </Button>
        )}
        <div className="flex gap-2">
          {(compare && previous ? [previous, photo] : [photo]).map((f) => (
            <figure className="min-w-0 flex-1" key={f.id}>
              <PlantImage
                alt="Pflanzenfoto"
                src={f.image}
                className="max-h-[55dvh] w-full rounded-xl bg-muted object-contain"
              />
              <figcaption className="bw-hint mt-1">
                {format(f.date, { dateStyle: "medium" })}
                {f.note && " · " + f.note}
              </figcaption>
            </figure>
          ))}
        </div>
        {photo.analysis && (
          <>
            <Assessment analysis={photo.analysis} />
            <p className="text-sm">{photo.analysis.reason}</p>
          </>
        )}
        {confirm ? (
          <>
            <p>
              Foto und zugehörige Analyse wirklich entfernen? Der Pflegeplan
              bleibt erhalten.
            </p>
            <Button variant="destructive" disabled={saving} onClick={remove}>
              Endgültig löschen
            </Button>
          </>
        ) : (
          <Button
            variant="ghost"
            className="text-negative"
            onClick={() => setConfirm(true)}
          >
            <Trash2 />
            Foto löschen
          </Button>
        )}
      </div>
    </Sheet>
  );
}
