import { DistributionEditor } from "./distribution-editor";
import { setDistribution } from "./distribution-keys";
import type { Domain } from "./distribution";
import type { Uncertainty } from "./model";

// A source edit replaces only the selected field. Matrix cells, recipes and
// test plans keep the same undo and save boundaries as their nominal inputs.
export function SourceDistribution({
  label,
  field,
  rate,
  sourceField = field,
  domain = "time",
  nominal,
  unit = "min",
  compact = true,
  settings,
  save,
}: {
  label: string;
  field: string;
  rate: string;
  sourceField?: string;
  domain?: Domain;
  nominal: number;
  unit?: string;
  compact?: boolean;
  settings?: Uncertainty;
  save: (uncertainty: Uncertainty | undefined) => void;
}) {
  return (
    <DistributionEditor
      {...{ label, nominal, unit, domain, compact, rate }}
      sourceField={sourceField}
      value={settings?.[field]}
      onChange={(d) => save(setDistribution(settings, field, d))}
    />
  );
}
