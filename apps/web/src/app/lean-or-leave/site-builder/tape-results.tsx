import { qty } from "./packaging";
import { tapeOutput } from "./week-isolation";
import type { WeekResult } from "./week-model";

export function TapeResults({
  run,
  releaseComparison,
}: {
  run: WeekResult;
  releaseComparison?: string;
}) {
  const { handedOver, partialArea, excludedArea } = tapeOutput(run.lots);
  return (
    <>
      <div>
        <span>QA released tape</span>
        <strong>{qty(run.area)} m²</strong>
        <small>
          {qty(run.plannedArea)} m² planned
          {releaseComparison && " · " + releaseComparison}
        </small>
      </div>
      <div className="ww-handover">
        <span>Tape handed over</span>
        <strong>{qty(handedOver)} m²</strong>
        <small>
          {partialArea
            ? "Includes " + qty(partialArea) + " m² from partial lots"
            : "At customer pickup"}
        </small>
        {excludedArea > 0 && (
          <small>
            {qty(excludedArea)} m² of plan excluded by roll isolation
          </small>
        )}
      </div>
    </>
  );
}
