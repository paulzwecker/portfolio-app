"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  Camera,
  Database,
  Download,
  History,
  LayoutGrid,
  Leaf,
  Plus,
  Sprout,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeSelector } from "@/components/app/theme-selector";
import { Sheet } from "./common";
import { BotanicalPlate } from "./illustration";
import { Month, type Actions } from "./calendar";
import { Collection, Log, PhotoSheet, PlantDetail } from "./collection";
import { Editor, type EditorMode } from "./editor";
import { localDay, status } from "./plan";
import {
  downloadGarden,
  readBackup,
  readGarden,
  saveGarden,
  type Garden,
} from "./storage";
import type { Plant, Photo } from "./types";

const tabs = [
  {
    id: "calendar",
    name: "Kalender",
    title: "Pflegekalender",
    icon: CalendarDays,
  },
  { id: "collection", name: "Pflanzen", title: "Meine Pflanzen", icon: Sprout },
  { id: "log", name: "Verlauf", title: "Verlauf", icon: History },
] as const;
type Page = (typeof tabs)[number]["id"];
type Modal = EditorMode | "backup" | "delete" | Photo;

function Backups({
  plants,
  restore,
  today,
  saving,
  close,
  error,
}: {
  plants: Plant[];
  restore: (plants: Plant[]) => void;
  today: string;
  saving: boolean;
  close: () => void;
  error: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Plant[] | null>(null);
  const [issue, setIssue] = useState("");
  const [loading, setLoading] = useState(false);
  return (
    <Sheet title="Speicher & Sicherung" close={close} error={error}>
      <div className="space-y-4 p-5 text-sm leading-relaxed">
        <strong>Nur in diesem Browser</strong>
        <p>
          Deine Pflanzen und Fotos bleiben auf diesem Gerät. Beim Löschen der
          Websitedaten oder im privaten Modus können sie verloren gehen. Sichere
          sie vor einem Gerätewechsel.
        </p>
        <Button
          className="w-full"
          disabled={saving || !plants.length}
          onClick={() => downloadGarden(plants, today)}
        >
          <Download />
          Sicherung herunterladen
        </Button>
        <p className="bw-hint">
          Die JSON-Datei enthält auch deine Fotos und ist unverschlüsselt.
          Bewahre sie privat auf.
        </p>
        <input
          ref={input}
          hidden
          type="file"
          accept=".json,application/json"
          aria-label="Sicherungsdatei"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setIssue("");
            setPending(null);
            setLoading(true);
            try {
              setPending(await readBackup(file));
            } catch (e) {
              setIssue((e as Error).message);
            } finally {
              setLoading(false);
            }
          }}
        />
        <Button
          disabled={loading || saving}
          variant="outline"
          className="w-full"
          onClick={() => input.current?.click()}
        >
          <Upload />
          Sicherung auswählen
        </Button>
        {issue && (
          <p role="alert" className="text-negative">
            {issue}
          </p>
        )}
        {pending && (
          <div className="space-y-3 rounded-xl bg-muted p-4">
            <p>
              {pending.length} Pflanzen in der Sicherung. Der aktuelle Bestand
              mit {plants.length} Pflanzen wird vollständig ersetzt.
            </p>
            <Button
              variant={plants.length ? "destructive" : "default"}
              disabled={saving}
              onClick={() => restore(pending)}
            >
              Sicherung wiederherstellen
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

function Welcome({ add }: { add: () => void }) {
  return (
    <section className="bw-welcome">
      <BotanicalPlate />
      <div className="relative max-w-[26rem]">
        <p className="bw-eyebrow">Dein Pflegekalender</p>
        <h1 className="mt-4 mb-4">Welche Pflanze zieht zuerst ein?</h1>
        <p className="mb-7 max-w-sm leading-relaxed text-muted-foreground">
          Fotografiere deine erste Pflanze. Blattwerk schlägt dir einen
          Pflegeplan vor und erinnert dich hier ans Gießen und Düngen.
        </p>
        <Button className="min-h-12 px-6" onClick={add}>
          <Camera />
          Erste Pflanze hinzufügen
        </Button>
      </div>
    </section>
  );
}

export function Blattwerk() {
  const [garden, setGarden] = useState<Garden | null>(null);
  const [today, setToday] = useState("");
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState<Page>("calendar");
  const [id, setId] = useState("");
  const [modal, setModal] = useState<Modal | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    let current = localDay();
    const refresh = () => {
      const now = localDay();
      if (now === current) return;
      const previous = current;
      current = now;
      setToday(now);
      setSelected((d) => (d === previous ? now : d));
    };
    readGarden()
      .then((g) => {
        if (active) {
          setGarden(g);
          setToday(current);
          setSelected(current);
        }
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const plants = garden?.plants ?? [];
  const plant = plants.find((p) => p.id === id);
  const warnings = plants.filter((p) =>
    ["urgent", "watch"].includes(status(p) ?? ""),
  );
  function navigate(next: Page, plantId = "") {
    setPage(next);
    setId(plantId);
    setError("");
    setNotice("");
    if (next === "calendar" && !plantId && !id) setSelected(today);
    window.scrollTo(0, 0);
  }
  function show(next: Modal | null) {
    if (busy.current) return;
    setError("");
    setModal(next);
  }
  async function persist(next: Plant[], message: string, after?: () => void) {
    if (busy.current || !garden) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const updated = await saveGarden(garden, next);
      setGarden(updated);
      setModal(null);
      after?.();
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  function replace(updated: Plant) {
    const old = plants.find((p) => p.id === updated.id);
    if (old === updated) return;
    const next = old
      ? plants.map((p) => (p.id === updated.id ? updated : p))
      : [...plants, updated];
    const event = updated.events.at(-1);
    const care =
      !modal && old && event && updated.events.length > old.events.length;
    const msg = care
      ? event.result === "moist"
        ? "Morgen erneut prüfen"
        : event.result === "defer"
          ? "Prüfung um eine Woche verschoben"
          : event.kind === "water"
            ? "Gießen eingetragen"
            : "Düngen eingetragen"
      : !modal
        ? "Eintrag zurückgenommen"
        : modal === "photo"
          ? "Foto gespeichert"
          : modal === "add"
            ? "Pflanze hinzugefügt"
            : "Änderungen gespeichert";
    void persist(next, msg, () => {
      if (modal === "add") {
        navigate("calendar");
        setSelected(today);
      } else if (care && selected !== today) setSelected(today);
    });
  }
  const actions: Actions = {
    today,
    saving,
    view: (p) => navigate(page, p.id),
    replace,
  };
  const close = () => show(null);
  const backup = () => show("backup");
  const add = () => show("add");
  return (
    <div lang="de" className="bw">
      <header className="border-b bg-card">
        <div className="bw-wrap bw-nav">
          <button
            className="flex items-center gap-2 text-xl font-bold tracking-tight"
            onClick={() => {
              navigate("calendar");
              setSelected(today);
            }}
          >
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
              <Leaf size={21} />
            </span>
            Blattwerk
          </button>
          {plants.length > 0 && (
            <nav aria-label="Blattwerk" className="flex gap-1">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  aria-current={page === t.id && !plant ? "page" : undefined}
                  onClick={() => navigate(t.id)}
                >
                  <t.icon size={16} />
                  {t.name}
                </button>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/"
              aria-label="Alle Apps"
              className="flex size-10 items-center justify-center gap-2 rounded-lg text-sm text-muted-foreground hover:bg-muted sm:w-auto sm:px-3"
            >
              <LayoutGrid size={18} />
              <span className="hidden sm:inline">Alle Apps</span>
            </Link>
            <ThemeSelector />
          </div>
        </div>
      </header>
      <main className="bw-wrap bw-main">
        {error && !modal && (
          <div
            className="mb-4 rounded-xl border bg-card p-4 text-sm text-negative"
            role="alert"
          >
            {error}{" "}
            <button className="underline" onClick={() => location.reload()}>
              Neu laden
            </button>
          </div>
        )}
        {!garden ? (
          !error && <p role="status">Pflanzen werden geladen …</p>
        ) : plant ? (
          <PlantDetail
            plant={plant}
            actions={actions}
            back={() => navigate(page)}
            edit={() => show("edit")}
            photo={() => show("photo")}
            inspect={show}
          />
        ) : !plants.length ? (
          <Welcome add={add} />
        ) : (
          <>
            <div className="bw-heading">
              <h1>{tabs.find((t) => t.id === page)?.title}</h1>
              <Button
                className="min-h-11"
                onClick={add}
                aria-label="Pflanze hinzufügen"
              >
                <Plus />
                Pflanze
                <span className="-ml-1 hidden sm:inline"> hinzufügen</span>
              </Button>
            </div>
            {page === "calendar" && (
              <>
                {warnings.length > 0 && (
                  <button
                    className="mb-4 flex w-full flex-wrap items-center justify-between gap-1 rounded-xl border bg-card px-4 py-3 text-left text-sm text-warning"
                    onClick={() =>
                      warnings.length === 1
                        ? actions.view(warnings[0])
                        : navigate("collection")
                    }
                  >
                    <strong>
                      {warnings.length === 1
                        ? warnings[0].name
                        : warnings.length + " Pflanzen"}{" "}
                      · Auffälligkeit im Foto
                    </strong>
                    <span>Hinweise ansehen →</span>
                  </button>
                )}
                <Month
                  plants={plants}
                  selected={selected}
                  select={setSelected}
                  actions={actions}
                />
              </>
            )}
            {page === "collection" && (
              <Collection plants={plants} actions={actions} />
            )}
            {page === "log" && (
              <Log plants={plants} actions={actions} inspect={show} />
            )}
          </>
        )}
        {garden && (
          <footer className="mt-7 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Database size={14} />
              Nur in diesem Browser gespeichert
            </span>
            <button
              className="min-h-10 font-medium text-primary underline-offset-2 hover:underline"
              onClick={backup}
            >
              Speicher &amp; Sicherung
            </button>
          </footer>
        )}
      </main>
      <div role="status" className="bw-toast">
        {notice}
      </div>
      {modal === "backup" && (
        <Backups
          plants={plants}
          today={today}
          error={error}
          saving={saving}
          close={close}
          restore={(items) =>
            void persist(items, "Sicherung wiederhergestellt", () =>
              navigate("calendar"),
            )
          }
        />
      )}
      {(modal === "add" || modal === "edit" || modal === "photo") && (
        <Editor
          mode={modal}
          existing={plant}
          today={today}
          saving={saving}
          error={error}
          close={close}
          save={replace}
          remove={() => show("delete")}
        />
      )}
      {modal === "delete" && plant && (
        <Sheet title="Pflanze löschen?" close={close} error={error}>
          <div className="space-y-4 p-5 text-sm">
            <p>
              Damit entfernst du {plant.name} mit allen Fotos, Terminen und
              Pflegeeinträgen aus diesem Browser.
            </p>
            <Button
              variant="destructive"
              disabled={saving}
              onClick={() =>
                void persist(
                  plants.filter((p) => p !== plant),
                  "Pflanze gelöscht",
                  () => navigate("collection"),
                )
              }
            >
              Endgültig löschen
            </Button>
          </div>
        </Sheet>
      )}
      {plant && modal && typeof modal === "object" && (
        <PhotoSheet
          photo={modal}
          previous={plant.photos[plant.photos.indexOf(modal) - 1]}
          saving={saving}
          error={error}
          close={close}
          remove={() =>
            replace({
              ...plant,
              photos: plant.photos.filter((f) => f !== modal),
            })
          }
        />
      )}
    </div>
  );
}
