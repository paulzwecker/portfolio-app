import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ImagePlus, LoaderCircle, Sparkles, X } from "lucide-react";
import type { Product, Site } from "./model";
import { reviewVsm } from "./vsm-draft";
import { prepareVsmImage, requestVsm, type VsmContext } from "./vsm-assist";

type Source = { notes: string; image?: string; context: VsmContext };
type Proposal = {
  source: Source;
  draft: string;
  before?: ReturnType<typeof reviewVsm>;
};
const noteLimit = 8000;
const separator = "\n\nConfirmed answers and corrections\n";

export function useVsmAssistant(
  site: Site,
  onReview: () => void,
  initial?: Pick<Source, "notes" | "image">,
) {
  const [notes, write] = useState(initial?.notes ?? "");
  const [image, preview] = useState(initial?.image);
  const [include, share] = useState(false);
  const [answer, respond] = useState("");
  const [proposal, update] = useState<Proposal>();
  const [busy, setBusy] = useState<"image" | "model">();
  const [error, warn] = useState("");
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  // The dialog owns the entire request lifetime. Aborting also discards late
  // responses when the previous generation has already left the server.
  function cancel() {
    current.current?.abort();
    current.current = null;
    setBusy(undefined);
    warn("");
  }
  async function attach(file?: File) {
    if (busy) return;
    preview(undefined);
    warn("");
    if (!file) return;
    setBusy("image");
    try {
      preview(await prepareVsmImage(file));
    } catch (e) {
      warn(e instanceof Error ? e.message : "Choose another map image.");
    } finally {
      setBusy(undefined);
    }
  }
  async function send(source: Source, previous?: string) {
    if (
      busy ||
      current.current ||
      source.notes.length > noteLimit ||
      (!source.notes.trim() && !source.image)
    )
      return;
    const controller = new AbortController();
    current.current = controller;
    setBusy("model");
    warn("");
    try {
      const draft = await requestVsm(
        { ...source, previous },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      // Preserve the last usable proposal if the replacement cannot be read.
      try {
        reviewVsm(draft, site);
      } catch (e) {
        warn(
          "Check the process description and try again. " +
            (e instanceof Error
              ? e.message
              : "The proposal could not be read."),
        );
        return;
      }
      update({
        source,
        draft,
        before: previous ? reviewVsm(previous, site) : undefined,
      });
      write(source.notes);
      respond("");
      onReview();
    } catch (e) {
      if (!controller.signal.aborted)
        warn(
          e instanceof Error
            ? e.message
            : "Could not draft this process. Try again.",
        );
    } finally {
      if (current.current === controller) {
        current.current = null;
        setBusy(undefined);
      }
    }
  }
  return {
    notes,
    write,
    image,
    attach,
    include,
    share,
    answer,
    respond,
    proposal,
    busy,
    error,
    cancel,
    send,
  };
}
type Assistant = ReturnType<typeof useVsmAssistant>;

function Names({ context }: { context: VsmContext }) {
  const categories = [
    ["Product", context.product ? [context.product] : []],
    ["Locations", context.locations],
    ["Labs", context.labs],
    ["Materials", context.materials],
    ["Equipment", context.equipment],
    ["Processes", context.processes],
  ] as const;
  if (!categories.some(([, list]) => list.length))
    return <small>No names from the plant catalogue included.</small>;
  return (
    <dl className="vsm-names">
      {categories.map(
        ([category, list]) =>
          list.length > 0 && (
            <div key={category}>
              <dt>{category}</dt>
              <dd>{list.join(" · ")}</dd>
            </div>
          ),
      )}
    </dl>
  );
}
function MapPreview({ image }: { image: string }) {
  return (
    <Image
      alt="Map selected for review"
      src={image}
      unoptimized
      width={560}
      height={300}
      className="vsm-preview"
    />
  );
}
function Request({
  ai,
  source,
  revision = false,
}: {
  ai: Assistant;
  source: Source;
  revision?: boolean;
}) {
  const count = Object.values(source.context).reduce<number>(
    (n, list) => n + (Array.isArray(list) ? list.length : list ? 1 : 0),
    0,
  );
  const shared = [
    source.notes.trim() && "notes",
    source.image && "map image",
    count > 0 && count + " catalogue " + (count === 1 ? "name" : "names"),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      {ai.error && <p role="alert">{ai.error}</p>}
      {ai.busy === "model" ? (
        <div className="vsm-actions" role="status">
          <span>
            <LoaderCircle aria-hidden size={16} /> Preparing a proposal…
          </span>
          <button type="button" onClick={ai.cancel}>
            Cancel request
          </button>
        </div>
      ) : (
        <div className="vsm-send">
          <p>
            {revision
              ? "OpenAI will receive the current draft and answers with the same source inputs."
              : "OpenAI will receive only the source inputs you select."}
            {shared && <strong className="vsm-included">{shared}</strong>}
          </p>
          <button
            type="button"
            className="vsm-generate"
            disabled={
              !!ai.busy ||
              source.notes.length > noteLimit ||
              (revision
                ? !ai.answer.trim()
                : !source.notes.trim() && !source.image)
            }
            onClick={() =>
              ai.send(source, revision ? ai.proposal?.draft : undefined)
            }
          >
            <Sparkles aria-hidden size={16} />
            {revision ? "Revise draft" : "Generate draft"}
          </button>
        </div>
      )}
    </>
  );
}
export function VsmSource({
  ai,
  site,
  product,
  choose,
  context,
}: {
  ai: Assistant;
  site: Site;
  product?: Product;
  choose: (id: string) => void;
  context: VsmContext;
}) {
  return (
    <section className="vsm-source" aria-label="Draft source">
      <p>
        Describe one process in English or German, or attach a redacted map.
        Remove personal and confidential details first.
      </p>
      <fieldset disabled={!!ai.busy}>
        <label>
          Process notes
          <textarea
            value={ai.notes}
            onChange={(e) => ai.write(e.target.value)}
            rows={4}
            maxLength={noteLimit}
            placeholder="What triggers the work? Who does each step? Include durations and the conditions for release or hold."
          />
        </label>
        <div className="vsm-file">
          <label>
            <ImagePlus size={17} aria-hidden />
            {ai.image ? "Replace image" : "Attach image"}
            <input
              type="file"
              aria-label="Map image"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void ai.attach(file);
              }}
            />
          </label>
          {ai.image ? (
            <button type="button" onClick={() => ai.attach()}>
              <X size={15} />
              Remove image
            </button>
          ) : (
            <small>
              {ai.busy === "image"
                ? "Preparing image…"
                : "PNG, JPEG or WebP · up to 12 MB"}
            </small>
          )}
        </div>
        {ai.image && <MapPreview image={ai.image} />}
        <section className="vsm-context">
          <label className="vsm-confirm">
            <input
              type="checkbox"
              checked={ai.include}
              onChange={(e) => ai.share(e.target.checked)}
            />
            Include plant names
          </label>
          {ai.include ? (
            <>
              <label>
                Context product
                <select
                  value={product?.id ?? ""}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">All products · no product name</option>
                  {site.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <details>
                <summary>Inspect names to send</summary>
                <Names context={context} />
              </details>
            </>
          ) : (
            <p>
              Share catalogue names to help match materials, locations and
              equipment. You can inspect the list before sending.
            </p>
          )}
        </section>
      </fieldset>
      <Request ai={ai} source={{ notes: ai.notes, context, image: ai.image }} />
    </section>
  );
}
export function VsmRevision({
  ai,
  onChange,
}: {
  ai: Assistant;
  onChange: () => void;
}) {
  const { proposal } = ai;
  if (!proposal) return null;
  const { source } = proposal;
  const notes = source.notes + separator + ai.answer;
  const left = Math.max(0, noteLimit - source.notes.length - separator.length);
  return (
    <section className="vsm-revision" aria-label="Revise proposal">
      <details>
        <summary>Review source inputs</summary>
        {source.image && <MapPreview image={source.image} />}
        {source.notes && <p className="vsm-notes">{source.notes}</p>}
        <Names context={source.context} />
      </details>
      {left ? (
        <>
          <label>
            Answers and corrections
            <textarea
              rows={2}
              placeholder="Answer outstanding questions or describe a change."
              maxLength={left}
              value={ai.answer}
              disabled={!!ai.busy}
              onChange={(e) => {
                ai.respond(e.target.value);
                onChange();
              }}
            />
          </label>
          <Request ai={ai} source={{ ...source, notes }} revision />
        </>
      ) : (
        <p>
          These notes have reached the limit. Shorten the source or edit the
          draft directly.
        </p>
      )}
    </section>
  );
}
