"use client";
import { useState } from "react";
import type { ProcessGraph, ProcessStep } from "./process-v7";
import { ProcessLevels, V7Canvas } from "./v7-editor-canvas";
import { hierarchy, projectGraph } from "./v7-editor-layout";
import "./v7-editor.css";

export function ProcessPath({
  model,
  steps,
  inspect,
}: {
  model: ProcessGraph;
  steps: ProcessStep[];
  inspect: (id: string) => void;
}) {
  const [level, openGroup] = useState<string>();
  const path = hierarchy(model).path(level);
  const parent = path.at(-1)?.id;
  return (
    <section className="ve-editor" aria-label="Process path">
      <div className="ve-top">
        <ProcessLevels path={path} openGroup={openGroup} />
        <span>
          Skipped paths appear in grey. Select a block to open it in Processes.
        </span>
      </div>
      <div className="ve-model">
        <V7Canvas
          key={parent}
          graph={model}
          view={projectGraph(model, parent)}
          steps={steps}
          select={({ item }) =>
            "kind" in item ? inspect(item.id) : openGroup(item.id)
          }
        />
      </div>
    </section>
  );
}
