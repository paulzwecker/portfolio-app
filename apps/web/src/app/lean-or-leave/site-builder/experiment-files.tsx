import { useRef, useState } from "react";
import { Download, FolderOpen } from "lucide-react";
import {
  openExperiment,
  saveExperiment,
  experimentSize,
} from "./experiment-file";
import type { MonteRequest } from "./monte-carlo";
import { STUDY_ENGINE } from "./week-study";

export function ExperimentFiles({
  request,
  load,
}: {
  request: MonteRequest;
  load?: (snapshot: MonteRequest) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const { input, period, form } = request;
  function save() {
    try {
      const data = saveExperiment(request);
      const url = URL.createObjectURL(
        new Blob([data], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download =
        "factory-twin-" +
        (form.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 64) || "experiment") +
        ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      warn("");
      setMessage("Download started · " + form.name);
    } catch (e) {
      setMessage("");
      warn((e as Error).message);
    }
  }
  async function open(file: File) {
    working(true);
    setMessage("");
    warn("");
    try {
      if (file.size > experimentSize)
        throw Error("Choose an experiment up to 5 MB.");
      const snapshot = openExperiment(await file.text());
      load?.(snapshot);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      working(false);
    }
  }
  return (
    <div className="ex-files">
      <div className="mc-buttons">
        <b>
          {input.variant.site.name} · {period.weeks}{" "}
          {period.weeks === 1 ? "week" : "weeks"} ·{" "}
          {period.continuous
            ? "Continuous repeat"
            : period.repeat
              ? "Repeat"
              : period.backlog
                ? "Backlog"
                : "Carry over"}
          {period.poolCheck && " · Pool check from " + period.poolCheck}
          {!!period.warmupWeeks && " · " + period.warmupWeeks + " wk warm-up"}
          {" · Engine v" + STUDY_ENGINE}
        </b>
        <input
          hidden
          ref={picker}
          type="file"
          accept=".json,application/json"
          aria-label="Experiment file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void open(file);
          }}
        />
        {load && (
          <button
            className="mc-light"
            disabled={busy}
            onClick={() => picker.current?.click()}
          >
            <FolderOpen size={15} />
            Open experiment
          </button>
        )}
        <button className="mc-light" disabled={busy} onClick={save}>
          <Download size={15} />
          Save experiment
        </button>
      </div>
      <small>
        Private JSON · Includes both plans, model text, source notes and all
        settings including stopping criteria. Crew names are replaced by codes.
        Results stay in this tab.
      </small>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
