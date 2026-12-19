import {
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { TaskIcon, Thumb, Warning } from "./common";
import {
  add,
  calendar,
  daysBetween,
  format,
  label,
  last,
  monthGrid,
  progress,
  record,
  relative,
  shiftMonth,
  task,
  undo,
  type Entry,
} from "./plan";
import type { Plant } from "./types";

export type Actions = {
  today: string;
  saving: boolean;
  view: (plant: Plant) => void;
  replace: (plant: Plant) => void;
};

export function CareRow({
  item,
  actions,
  detail = false,
  historical = false,
}: {
  item: Entry;
  actions: Actions;
  detail?: boolean;
  historical?: boolean;
}) {
  const { plant: p, kind, event, date } = item;
  const { today, saving, view, replace } = actions;
  const water = kind === "water";
  const late = date < today && !event;
  const name = detail ? (event ? label(event) : task[kind]) : p.name;
  const info = event
    ? detail
      ? relative(event.date, today) +
        (event.date !== date
          ? " · Nächste Prüfung " + relative(date, today)
          : "")
      : label(event)
    : water
      ? "Erde prüfen"
      : "Trockendünger prüfen";
  const allowed = detail || (!historical && date <= today);
  const wait = kind === "feed" && last(p, "feed", true);
  const early = wait && add(wait.date, p.feedDays) > today;
  const overdue = daysBetween(date, today);
  return (
    <article className="bw-row">
      <div className="flex items-center gap-3">
        {detail ? <TaskIcon kind={kind} /> : <Thumb plant={p} />}
        <div className="min-w-0 flex-1 text-sm">
          {detail ? (
            <strong>{name}</strong>
          ) : (
            <button
              className="block text-left font-semibold hover:underline"
              onClick={() => view(p)}
            >
              {name}
            </button>
          )}
          <p className="text-muted-foreground">
            {!detail && p.room && p.room + " · "}
            {info}
            {late && (
              <span className="text-warning">
                {" "}
                · {overdue === 1 ? "1 Tag" : overdue + " Tage"} überfällig
              </span>
            )}
            {detail && !late && !event && " · " + relative(date, today)}
          </p>
          {!detail && <Warning plant={p} />}
        </div>
        {!detail && <TaskIcon kind={kind} />}
        {event && <CircleCheck size={18} className="text-primary" />}
      </div>
      {event
        ? last(p, event.kind) === event && (
            <button
              className="mt-2 flex min-h-8 items-center gap-1 text-xs font-medium text-muted-foreground hover:underline"
              disabled={saving}
              onClick={() => replace(undo(p, event))}
            >
              <Undo2 size={14} />
              Rückgängig
            </button>
          )
        : allowed && (
            <>
              {early && (
                <p className="bw-hint mt-2">
                  Der eingestellte Abstand zur letzten Düngung läuft noch.
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  disabled={saving || !!early}
                  className="min-h-11 flex-1"
                  onClick={() => replace(record(p, kind, today, "done"))}
                >
                  <Check />
                  {water ? "Gegossen" : "Gedüngt"}
                </Button>
                {(water || date <= today) && (
                  <Button
                    variant="outline"
                    className="min-h-11 flex-1"
                    disabled={saving}
                    onClick={() =>
                      replace(record(p, kind, today, water ? "moist" : "defer"))
                    }
                  >
                    {water ? "Noch feucht" : "+ 7 Tage"}
                  </Button>
                )}
              </div>
            </>
          )}
    </article>
  );
}

export function Timeliness({
  plants,
  today,
}: {
  plants: Plant[];
  today: string;
}) {
  const { onTime, late, open, total } = progress(plants, today);
  const percent = total ? Math.round((onTime * 100) / total) : null;
  return (
    <section className="bw-stat">
      <div
        className="bw-ring"
        style={{
          background: `conic-gradient(var(--primary) ${percent ?? 0}%,var(--border) 0)`,
        }}
      >
        <strong>{percent === null ? "–" : percent + " %"}</strong>
      </div>
      <div>
        <h3 className="font-semibold">Gießplan · 30 Tage</h3>
        <p className="bw-hint">
          {total
            ? `${onTime} pünktlich · ${late} verspätet · ${open} überfällig`
            : "Noch keine fälligen Kontrollen abgeschlossen"}
        </p>
        <details className="mt-1 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-primary">
            Wie zählt das?
          </summary>
          <p className="mt-2 max-w-md">
            Pünktliche Feuchteprüfungen geteilt durch alle Prüfungen der letzten
            30 Tage und noch überfällige Termine. „Noch feucht“ zählt als
            Kontrolle. Morgen prüfst du wieder.
          </p>
        </details>
      </div>
    </section>
  );
}

export function Month({
  plants,
  selected,
  select,
  actions,
}: {
  plants: Plant[];
  selected: string;
  select: (d: string) => void;
  actions: Actions;
}) {
  const { today } = actions;
  const grid = monthGrid(selected);
  const map = calendar(plants, today, grid[0], grid[grid.length - 1]);
  const all = map.get(selected) ?? [];
  const past = selected < today;
  const isToday = selected === today;
  const open = all
    .filter((e) => !e.event)
    .sort((a, b) => a.date.localeCompare(b.date));
  const done = all.filter((e) => e.event);
  const next = plants
    .flatMap((p) => [p.waterDue, ...(p.feedPaused ? [] : [p.feedDue])])
    .filter((d) => d > today)
    .sort()[0];
  return (
    <div className="bw-columns">
      <div className="flex flex-col gap-4">
        <section className="bw-card bw-calendar" aria-label="Monatskalender">
          <div className="flex items-center gap-1">
            <h2 className="mr-auto text-lg font-semibold tracking-tight">
              {format(selected, { month: "long", year: "numeric" })}
            </h2>
            <Button variant="outline" size="sm" onClick={() => select(today)}>
              Heute
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Vorheriger Monat"
              disabled={selected <= "1900-01-31"}
              onClick={() => select(shiftMonth(selected, -1))}
            >
              <ChevronLeft />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Nächster Monat"
              disabled={selected >= "2100-12-01"}
              onClick={() => select(shiftMonth(selected, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="bw-grid">
            {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day) => (
              <span key={day}>{day}</span>
            ))}
            {grid.map((date) => {
              const list = map.get(date) ?? [];
              const flags = [
                list.some((e) => !e.event && e.kind === "water")
                  ? "Gießen"
                  : "",
                list.some((e) => !e.event && e.kind === "feed") ? "Düngen" : "",
                list.some((e) => !!e.event) ? "Erledigt" : "",
              ];
              return (
                <button
                  key={date}
                  aria-label={[
                    format(date, {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    }),
                    ...flags.filter(Boolean),
                  ].join(", ")}
                  aria-pressed={selected === date}
                  aria-current={date === today ? "date" : undefined}
                  className={
                    date.slice(0, 7) === selected.slice(0, 7) ? "" : "bw-out"
                  }
                  onClick={() => select(date)}
                >
                  {Number(date.slice(-2))}
                  <span className="bw-dots">
                    {flags.map(
                      (flag, i) =>
                        flag && (
                          <i
                            key={flag}
                            className={["water", "feed", "done"][i]}
                          />
                        ),
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="bw-legend">
            <span>
              <i className="water" />
              Gießen
            </span>
            <span>
              <i className="feed" />
              Düngen
            </span>
            <span>
              <i className="done" />
              Erledigt
            </span>
          </div>
        </section>
        <div className="hidden md:block">
          <Timeliness plants={plants} today={today} />
        </div>
      </div>
      <section
        aria-label="Tagesplan"
        className="bw-card self-start px-5 py-5 sm:px-7"
      >
        <div className="mb-1 flex items-center justify-between gap-2">
          <div>
            <p className="bw-eyebrow">
              {format(selected, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">
              {isToday ? "Heute" : past ? "Rückblick" : "Vorschau"}
            </h2>
          </div>
          {isToday && all.length > 0 && (
            <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
              {done.length} von {all.length} erledigt
            </span>
          )}
          {!isToday && (
            <Button variant="outline" size="sm" onClick={() => select(today)}>
              Zu heute
            </Button>
          )}
        </div>
        <div aria-live="polite">
          {!open.length && (
            <div className="flex flex-col items-center gap-2 py-7 text-center">
              <CalendarCheck
                size={32}
                strokeWidth={1.6}
                className="text-primary"
              />
              <strong className="text-sm">
                {isToday
                  ? "Für heute ist alles erledigt."
                  : done.length
                    ? "Alle Termine erledigt."
                    : "Keine Termine an diesem Tag."}
              </strong>
              {isToday && next && (
                <button
                  className="text-sm text-primary hover:underline"
                  onClick={() => select(next)}
                >
                  Nächste Prüfung · {relative(next, today)}
                </button>
              )}
            </div>
          )}
          {open.length > 0 && !isToday && (
            <p className="bw-hint my-3">
              {past
                ? "Offene Prüfungen findest du auch unter „Heute“."
                : "Voraussichtliche Termine verschieben sich mit der tatsächlichen Pflege."}
            </p>
          )}
          {open.map((item) => (
            <CareRow
              key={item.plant.id + item.kind}
              actions={actions}
              historical={past}
              item={item}
            />
          ))}
          {isToday && open.length > 0 && (
            <p className="bw-hint mb-2">
              {open.some((e) => e.kind === "water") &&
                "Noch feucht? Dann prüfst du morgen erneut. "}
              {open.some((e) => e.kind === "feed") &&
                "Nur bei Wachstum und laut Packung düngen."}
            </p>
          )}
          {done.length > 0 && (
            <h3 className="bw-eyebrow mt-6 mb-1">Erledigt</h3>
          )}
          {done.map((item) => (
            <CareRow
              key={item.plant.id + item.kind}
              actions={actions}
              historical={past}
              item={item}
            />
          ))}
        </div>
      </section>
      <div className="md:hidden">
        <Timeliness plants={plants} today={today} />
      </div>
    </div>
  );
}
