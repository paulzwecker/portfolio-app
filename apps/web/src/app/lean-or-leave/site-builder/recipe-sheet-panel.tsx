import { useContext, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ImagePlus, Plus, Sparkles } from "lucide-react";
import { blankMaterial } from "./materials";
import { MaterialDialog } from "./materials-editor";
import type { Material, Site } from "./model";
import type { RecipeDraft } from "./recipe-drafts";
import { SimulationContext } from "./simulation-context";
import { prepareVsmImage } from "./vsm-assist";
import {
  matchesUnit,
  readSheet,
  resolvedMaterial,
  sheetDraft,
  sheetExample,
  sheetRequest,
  type Sheet,
} from "./recipe-sheet";

export function RecipeSheetPanel({
  site,
  apply,
  cancel,
}: {
  site: Site;
  apply: (draft: RecipeDraft) => void;
  cancel: () => void;
}) {
  const assistant = useContext(SimulationContext);
  const online = assistant && !assistant.preview;
  const [notes, setNotes] = useState("");
  const [image, setImage] = useState<string>();
  const [proposal, setProposal] = useState<Sheet>();
  const [adding, add] = useState<{ index: number; initial: Material }>();
  const [created, stage] = useState<Material[]>([]);
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  const catalog = [...(site.materials ?? []), ...created];
  const missing =
    proposal?.rows.filter((row) => !resolvedMaterial(row, catalog)).length ?? 0;
  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    working(true);
    warn("");
    try {
      await action(request.signal);
    } catch (e) {
      if (!request.signal.aborted)
        warn(e instanceof Error ? e.message : "Check the recipe sheet.");
    } finally {
      pending.current = null;
      working(false);
    }
  }
  function review(remote: boolean) {
    void run(async (signal) => {
      let source = notes;
      if (remote) {
        const { chat } = await import("./assistant-review");
        if (signal.aborted) return;
        const answer = await chat(sheetRequest(notes, image), signal);
        if (signal.aborted) return;
        if (
          answer.simulation ||
          answer.changes.length ||
          answer.questions.length ||
          answer.backlog?.length
        )
          throw Error(
            "The assistant could not transcribe every row. Check the source or use local review.",
          );
        source = answer.reply;
      }
      setProposal(readSheet(source, catalog));
    });
  }
  function match(index: number, match?: Material) {
    if (!proposal) return;
    setProposal({
      ...proposal,
      rows: proposal.rows.map((row, i) =>
        i === index ? { ...row, match } : row,
      ),
    });
    warn("");
  }
  return (
    <section className="sbr-create sbr-sheet" aria-label="Recipe sheet">
      <div className="sbma-heading">
        <button
          className="sbma-map"
          type="button"
          onClick={() => {
            pending.current?.abort();
            cancel();
          }}
        >
          <ArrowLeft size={15} /> Back to recipe
        </button>
        <h3>Recipe sheet</h3>
      </div>
      {proposal ? (
        <>
          <strong>
            {proposal.name} · {proposal.rows.length - 1}{" "}
            {proposal.rows.length === 2 ? "input" : "inputs"} ·{" "}
            {proposal.phases.length}{" "}
            {proposal.phases.length === 1 ? "step" : "steps"}
          </strong>
          <div role="status">
            {missing
              ? `Match ${missing} more ${missing === 1 ? "material" : "materials"}. Only matching units are offered.`
              : "All materials matched. Check quantities and steps before using the draft."}
          </div>
          {proposal.rows.map((row, i) => {
            const label =
              (i === 0 ? "Output" : "Input " + i) + " · " + row.source;
            const selected = resolvedMaterial(row, catalog);
            return (
              <div key={i} className="sbr-material">
                <label className="sbi-field">
                  {label}
                  {row.portion &&
                    " · " + row.portion.amount + " " + row.portion.unit}
                  <select
                    aria-label={label}
                    value={selected?.id ?? ""}
                    required
                    data-unmatched={!selected}
                    onChange={(e) =>
                      match(
                        i,
                        catalog.find((m) => m.id === e.target.value),
                      )
                    }
                  >
                    <option value="">Choose material</option>
                    {catalog
                      .filter((m) => matchesUnit(row, m))
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} · {m.unit}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="sbma-map"
                  aria-label={"New material for " + label}
                  onClick={() =>
                    add({
                      index: i,
                      initial: {
                        ...blankMaterial(),
                        name: row.source === "?" ? "" : row.source,
                        unit: row.portion?.unit ?? "kg",
                        materialType: i ? "raw" : "wip",
                      },
                    })
                  }
                >
                  <Plus size={15} />
                  New
                </button>
              </div>
            );
          })}
          {adding && (
            <MaterialDialog
              site={{ ...site, materials: catalog }}
              initial={adding.initial}
              cancel={() => add(undefined)}
              saveLabel="Add to draft"
              fixedUnit={!!proposal.rows[adding.index].portion}
              save={(m) => {
                stage([...created, m]);
                match(adding.index, m);
                add(undefined);
              }}
            />
          )}
          <ol>
            {proposal.phases.map((p, i) => (
              <li key={i}>
                {p.name} · {p.minutes} min{p.attendance && " · " + p.attendance}
                {p.people !== undefined && " · " + p.people + " staff"}
              </li>
            ))}
          </ol>
          <details>
            <summary>Check original sheet</summary>
            {notes && <pre>{notes}</pre>}
            {image && (
              <Image
                unoptimized
                src={image}
                alt="Original recipe sheet"
                width={560}
                height={300}
              />
            )}
          </details>
          <div className="sbr-actions">
            <button
              type="button"
              className="sbma-map"
              onClick={() => {
                setProposal(undefined);
                warn("");
              }}
            >
              Revise sheet
            </button>
            <button
              type="button"
              disabled={!!missing}
              className="sbma-primary"
              onClick={() => {
                try {
                  apply(sheetDraft(proposal, site.materials ?? [], created));
                } catch (e) {
                  warn(
                    e instanceof Error
                      ? e.message
                      : "Check the material matches.",
                  );
                }
              }}
            >
              Use draft
            </button>
          </div>
          <small>
            Adjust amounts, timing and staffing in the recipe editor. Only
            Create recipe saves the recipe and new materials.
          </small>
        </>
      ) : (
        <>
          <label className="sbi-field">
            Recipe sheet text
            <textarea
              value={notes}
              placeholder={sheetExample}
              disabled={busy}
              rows={6}
              onChange={(e) => {
                setNotes(e.target.value);
                warn("");
              }}
            />
          </label>
          <small>
            Paste rows separated by tabs or semicolons. Use ? for an unknown
            material. Local review keeps the sheet on this device.
          </small>
          <div className="sbr-actions">
            <button
              type="button"
              className="sbma-map"
              disabled={!!notes || busy || !!image}
              onClick={() => setNotes(sheetExample)}
            >
              Try example
            </button>
            <button
              type="button"
              className="sbma-primary"
              disabled={busy || !notes.trim() || !!image}
              onClick={() => review(false)}
            >
              Review locally
            </button>
          </div>
          {online && (
            <div className="sbr-transcribe">
              <strong>
                <Sparkles size={15} /> Read notes or a photo with the assistant
              </strong>
              <small>
                Only the text above and the selected image go to OpenAI. Remove
                confidential information before sending. Material matching
                happens on this device.
              </small>
              {image && (
                <Image
                  unoptimized
                  src={image}
                  alt="Recipe sheet to send"
                  width={560}
                  height={300}
                />
              )}
              <div className="sbr-actions">
                {image ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setImage(undefined)}
                  >
                    Remove image
                  </button>
                ) : (
                  <label className="sbma-map">
                    <ImagePlus size={15} /> Add image
                    <input
                      type="file"
                      aria-label="Recipe image"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={busy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file)
                          void run(async (signal) => {
                            const data = await prepareVsmImage(file).catch(
                              () => {
                                throw Error(
                                  "Choose a legible JPEG, PNG or WebP of one recipe under 12 MB.",
                                );
                              },
                            );
                            if (!signal.aborted) setImage(data);
                          });
                      }}
                    />
                  </label>
                )}
                {busy ? (
                  <button
                    type="button"
                    onClick={() => pending.current?.abort()}
                  >
                    Cancel request
                  </button>
                ) : (
                  <button
                    type="button"
                    className="sbma-primary"
                    disabled={assistant.busy || (!notes.trim() && !image)}
                    onClick={() => review(true)}
                  >
                    Send sheet to assistant
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
      {error && <span role="alert">{error}</span>}
    </section>
  );
}
