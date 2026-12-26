import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Download, FileUp, LoaderCircle } from "lucide-react";
import {
  MAX_STUDY_BYTES,
  STUDY_ENGINE,
  measures,
  shiftMeasures,
  equipmentMeasures,
  readStudy,
  serializeStudy,
  type StudyArchive,
  type StudyMetrics,
} from "./week-study";
import {
  studyPeriod,
  type StudyCalculation,
  type StudyRequest,
  type StudyReply,
} from "./study-results";
import "./study-transfer.css";

export type OpenedStudy = StudyArchive &
  (
    | { calculated: StudyCalculation; issue?: never }
    | { calculated?: never; issue: string }
  );
type Transfer = {
  input: StudyRequest;
  archive?: StudyArchive;
  prompt?: "import" | "compare";
};
type Props = {
  current: StudyRequest;
  replaceEdited: boolean;
  onImport: (file: OpenedStudy) => void;
  onError: (message: string) => void;
};

function weeks(n: number) {
  return n === 1 ? "1 week" : n + " weeks";
}

function download(data: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([data], { type: "application/json" }),
  );
  link.href = url;
  link.download =
    "Factory-Twin-" + new Date().toISOString().replaceAll(":", "-") + ".json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function StudyTransfer({
  current,
  onImport,
  onError,
  replaceEdited,
}: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Transfer>();
  const [reading, setReading] = useState(false);
  async function load(file: File) {
    setReading(true);
    onError("");
    try {
      if (file.size > MAX_STUDY_BYTES) throw Error("This file exceeds 2 MB.");
      const archive = readStudy(await file.text());
      const { study, comparison, engine } = archive;
      setPending({
        archive,
        input: { study, comparison },
        prompt: engine !== STUDY_ENGINE || replaceEdited ? "import" : undefined,
      });
    } catch (e) {
      onError(
        e instanceof Error ? e.message : "Could not read the experiment file.",
      );
    } finally {
      setReading(false);
    }
  }
  const busy = reading || !!pending;
  const compare = current.comparison;
  return (
    <>
      <button
        title="Import experiment file"
        aria-label="Import experiment file"
        aria-disabled={busy}
        onClick={() => !busy && picker.current?.click()}
      >
        <FileUp size={17} />
      </button>
      <input
        type="file"
        accept=".json,application/json"
        hidden
        ref={picker}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file && !busy) void load(file);
        }}
      />
      <button
        title={
          compare
            ? "Export plan or comparison"
            : "Export experiment · " + weeks(studyPeriod(current).weeks)
        }
        aria-label="Export experiment"
        disabled={!current.study.plan.orders.length}
        aria-disabled={busy}
        onClick={() => {
          if (busy) return;
          onError("");
          setPending({
            input: current,
            prompt: compare ? "compare" : undefined,
          });
        }}
      >
        <Download size={17} />
      </button>
      {pending && (
        <TransferDialog
          job={pending}
          replaceEdited={replaceEdited}
          proceed={(input) =>
            setPending({ ...pending, input, prompt: undefined })
          }
          cancel={() => setPending(undefined)}
          finish={(response) => {
            setPending(undefined);
            if ("error" in response) {
              if (
                response.inputIssue &&
                pending.archive &&
                !pending.archive.recorded
              ) {
                onImport({ ...pending.archive, issue: response.error });
                return;
              }
              onError(response.error);
              return;
            }
            if (pending.archive) {
              onImport({ ...pending.archive, calculated: response });
              return;
            }
            try {
              download(
                serializeStudy(
                  pending.input.study,
                  { savedAt: new Date().toISOString(), ...response.outcome },
                  pending.input.comparison,
                ),
              );
            } catch (e) {
              onError(
                e instanceof Error
                  ? e.message
                  : "Export failed. Check the plant and orders.",
              );
            }
          }}
        />
      )}
    </>
  );
}

function TransferDialog({
  job,
  replaceEdited,
  cancel,
  proceed,
  finish,
}: {
  job: Transfer;
  replaceEdited: boolean;
  cancel: () => void;
  proceed: (input: StudyRequest) => void;
  finish: (reply: StudyReply) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useEffectEvent(finish);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    if (job.prompt) return;
    let active = true;
    let worker: Worker | undefined;
    const failed = () => {
      if (active)
        done({
          error: "Unable to calculate this experiment. Please try again.",
        });
    };
    try {
      worker = new Worker(new URL("./study.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }: MessageEvent<StudyReply>) => {
        if (active) done(data);
      };
      worker.onerror = failed;
      worker.onmessageerror = failed;
      // Recorded figures are intentionally excluded from the worker payload.
      worker.postMessage(job.input);
    } catch {
      queueMicrotask(failed);
    }
    return () => {
      active = false;
      worker?.terminate();
    };
  }, [job]);
  const { input, archive, prompt } = job;
  const duration = weeks(studyPeriod(input).weeks);
  return (
    <dialog
      ref={dialog}
      className="study-dialog"
      onCancel={cancel}
      aria-labelledby="study-title"
    >
      <h2 id="study-title">
        {prompt === "compare" ? (
          "What should the file include?"
        ) : prompt ? (
          "Open experiment?"
        ) : (
          <>
            <LoaderCircle size={18} /> Calculating {duration}…
          </>
        )}
      </h2>
      {prompt === "compare" ? (
        <p>
          The comparison includes both plant models, baseline orders and the
          selected horizon. Files contain free text and coded crew data. Review
          before sharing.
        </p>
      ) : prompt && archive ? (
        <>
          {archive.engine !== STUDY_ENGINE && (
            <p>
              Saved with engine {archive.engine}. Results may change with engine{" "}
              {STUDY_ENGINE}.{" "}
              {archive.recorded
                ? "The saved summary will remain available for comparison."
                : "This older file contains inputs only. The original results are unavailable."}
            </p>
          )}
          {replaceEdited && (
            <p>
              This will replace your edited import in this tab. Export your
              changes first to keep them.
            </p>
          )}
          <p>Your plant stays unchanged.</p>
        </>
      ) : (
        <p role="status">
          {archive
            ? "Checking the file against the current engine."
            : "Preparing the inputs and result summary."}
        </p>
      )}
      <footer>
        <button onClick={cancel}>Cancel</button>
        {prompt === "compare" && (
          <button onClick={() => proceed({ study: input.study })}>
            Plan only · {weeks(input.study.period?.weeks ?? 1)}
          </button>
        )}
        {prompt && (
          <button className="study-confirm" onClick={() => proceed(input)}>
            {prompt === "compare"
              ? "Export comparison · " + duration
              : "Recalculate and open"}
          </button>
        )}
      </footer>
    </dialog>
  );
}

const recordedLabels = { ...measures, ...shiftMeasures, ...equipmentMeasures };
const keys = Object.keys(recordedLabels) as (keyof StudyMetrics)[];
const value = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 4 })
  .format;
function differs(a: StudyMetrics, b: StudyMetrics) {
  return keys.some((k) => a[k] !== b[k]);
}

export function ImportRecord({
  file,
  edited,
}: {
  file: OpenedStudy;
  edited: boolean;
}) {
  const { recorded, engine } = file;
  const calculated = file.calculated?.outcome;
  const changed =
    calculated &&
    recorded &&
    (differs(recorded.variant, calculated.variant) ||
      (recorded.baseline &&
        calculated.baseline &&
        differs(recorded.baseline, calculated.baseline)));
  const label = !calculated
    ? "Inputs only · Recalculation unavailable"
    : !recorded
      ? "Inputs only · No saved results"
      : changed
        ? "Results differ from file"
        : "Saved figures match";
  return (
    <details className="study-record" data-warning={!recorded || !!changed}>
      <summary>
        Import · {weeks(studyPeriod(file).weeks)} · {label}
        {edited ? " · Edited in this tab · Export to keep changes" : ""}
      </summary>
      <p>
        File engine {engine} ·{" "}
        {calculated ? "Recalculated with" : "Checked with"} engine{" "}
        {STUDY_ENGINE}
        {recorded &&
          " · Saved " + new Date(recorded.savedAt).toLocaleString("en-GB")}
      </p>
      {!calculated ? (
        <p role="alert">{file.issue} Check the plan before exporting.</p>
      ) : (
        <>
          <p>
            These figures reflect the file at import, before edits. The
            simulation always recalculates from inputs. Excluded plan covers
            isolated rolls only. Whole-lot expiry appears separately. Actual
            scrap is unmeasured.
          </p>
          <div className="study-tables">
            {(["variant", "baseline"] as const).map((side) => {
              const result = calculated[side];
              const saved = recorded?.[side];
              if (!result) return null;
              return (
                <table key={side}>
                  <caption>
                    {side === "baseline"
                      ? "Baseline"
                      : calculated.baseline
                        ? "Variant"
                        : "Plan"}
                  </caption>
                  <thead>
                    <tr>
                      <th>Measure</th>
                      <th>File</th>
                      <th>Recalculated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.map((key) => {
                      const a = saved?.[key],
                        b = result[key];
                      if (a === undefined && b === undefined) return null;
                      const changed = !!saved && a !== b;
                      const display =
                        changed &&
                        a !== undefined &&
                        b !== undefined &&
                        value(a) === value(b)
                          ? String
                          : value;
                      return (
                        <tr key={key} data-change={changed}>
                          <th scope="row">{recordedLabels[key]}</th>
                          <td>{a === undefined ? "—" : display(a)}</td>
                          <td>{b === undefined ? "—" : display(b)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              );
            })}
          </div>
        </>
      )}
    </details>
  );
}
