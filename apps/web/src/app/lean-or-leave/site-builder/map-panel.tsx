import { useEffect, useRef, useState, type ReactNode } from "react";
import { Copy, Group, Ungroup, X } from "lucide-react";
import { assembly } from "./geometry";
import { copySelection, groupSelection, withGroup } from "./map-groups";
import { names, type Asset, type Site } from "./model";

export function MapPanel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = panel.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={panel}
      className="sb-map-panel"
      aria-label={title}
      onCancel={onClose}
    >
      <header>
        <h2>{title}</h2>
        <button className="sb-icon" aria-label="Schließen" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function GroupPanel({
  site,
  asset,
  onClose,
  onApply,
}: {
  site: Site;
  asset?: Asset;
  onClose: () => void;
  onApply: (next: Site, id: string, context?: Asset[]) => void;
}) {
  const [initial] = useState(() => withGroup(site, asset ? [asset.id] : []));
  const [picked, setPicked] = useState(initial);
  const [query, search] = useState("");
  const [processes, setProcesses] = useState(false);
  const [error, setError] = useState(false);
  const selected = picked.map((a) => a.id);
  const size = assembly(site, selected).length;
  const grouped =
    picked[0]?.groupId && picked.every((a) => a.groupId === picked[0].groupId);
  const shown = [
    ...initial,
    ...site.assets.filter((a) => !initial.includes(a)),
  ].filter((a) =>
    (names[a.kind] + " " + a.name)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function toggle(a: Asset) {
    setError(false);
    const group = withGroup(site, [a.id]);
    setPicked(
      picked.includes(a)
        ? picked.filter((b) => !group.includes(b))
        : [...picked, ...group],
    );
  }
  function duplicate() {
    const result = copySelection(site, selected, processes);
    if (!result) return setError(true);
    onApply(result.site, result.copies[0].id, [...picked, ...result.copies]);
  }
  return (
    <MapPanel title="Gruppen und Kopien" onClose={onClose}>
      <p>
        Gruppierte Bausteine bewegen sich gemeinsam. Beim Kopieren bleiben ihre
        Abstände erhalten.
      </p>
      <input
        type="search"
        aria-label="Bausteine suchen"
        placeholder="Name oder Typ suchen"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <div className="sb-map-list">
        {shown.length === 0 && <p>Keine passenden Bausteine</p>}
        {shown.map((a) => (
          <label key={a.id}>
            <input
              type="checkbox"
              checked={picked.includes(a)}
              onChange={() => toggle(a)}
            />
            <span>{a.name}</span>
            {a.groupId && <Group size={15} aria-label="Gruppiert" />}
            <small>{names[a.kind]}</small>
          </label>
        ))}
      </div>
      <div className="sb-map-count">
        <b>{picked.length} ausgewählt</b>
        <button
          disabled={!picked.length}
          onClick={() => {
            setPicked([]);
            setError(false);
          }}
        >
          Auswahl leeren
        </button>
      </div>
      {size > picked.length && (
        <p>Mit Halleninhalt werden {size} Bausteine kopiert.</p>
      )}
      <label className="sb-map-check">
        <input
          type="checkbox"
          checked={processes}
          onChange={(e) => setProcesses(e.target.checked)}
        />
        Freigaben, Rezepte und Flüsse mitkopieren
      </label>
      <p>Bestände und Personalzuordnungen bleiben beim Original.</p>
      {error && (
        <p role="alert">
          Kein freier Platz für diese Kopie gefunden. Verkleinere die Auswahl
          oder vergrößere das Gelände.
        </p>
      )}
      <footer>
        {grouped ? (
          <button
            onClick={() =>
              onApply(groupSelection(site, selected, true), selected[0])
            }
          >
            <Ungroup size={16} />
            Gruppe lösen
          </button>
        ) : (
          <button
            disabled={picked.length < 2}
            onClick={() => onApply(groupSelection(site, selected), selected[0])}
          >
            <Group size={16} />
            Gruppieren
          </button>
        )}
        <button disabled={!picked.length} onClick={duplicate}>
          <Copy size={16} />
          Auswahl kopieren
        </button>
      </footer>
    </MapPanel>
  );
}
