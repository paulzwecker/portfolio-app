"use client";

import { useEffect, useState } from "react";
import type { DcfScenario } from "@/lib/domain-contracts";
import { shiftDecimal } from "@/lib/model-decimal";
import { Button } from "@/components/ui/button";

export interface EditorIntegration {
  directEdit?: boolean;
  onDone?: (accepted: boolean) => void;
  onDraftStateChange?: (dirty: boolean, busy: boolean) => void;
}

export function useDraftProtection(
  dirty: boolean,
  busy: boolean,
  report: EditorIntegration["onDraftStateChange"],
) {
  useEffect(() => {
    report?.(dirty, busy);
  }, [dirty, busy, report]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
}

export function DraftScenarioSwitch({
  value,
  onChange,
  label = "Draft scenario",
}: {
  value: DcfScenario;
  onChange: (value: DcfScenario) => void;
  label?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg border bg-secondary/40 p-1"
    >
      {(["BEAR", "BASE", "BULL"] as const).map((name) => (
        <Button
          key={name}
          size="sm"
          type="button"
          variant={name === value ? "secondary" : "ghost"}
          aria-pressed={name === value}
          onClick={() => onChange(name)}
        >
          {name[0] + name.slice(1).toLowerCase()}
        </Button>
      ))}
    </div>
  );
}

export function ForecastYear({
  value,
  years,
  onChange,
}: {
  value: number;
  years: number[];
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      Forecast year
      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="min-h-10 rounded-md border bg-background px-2 text-sm font-medium text-foreground"
      >
        {years.map((year) => (
          <option value={year} key={year}>
            Year {year}
          </option>
        ))}
      </select>
    </label>
  );
}

export function RatioField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | number;
  onChange: (str: string) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label className="block min-w-0 space-y-1.5 text-xs font-medium">
      <span>{label} (%)</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={typed ?? shiftDecimal(String(value), 2)}
        onChange={(e) => {
          setTyped(e.target.value);
          onChange(shiftDecimal(e.target.value.replace(",", "."), -2));
        }}
        onBlur={() => setTyped(null)}
        className="min-h-10 w-full rounded-md border bg-background px-3 py-2 text-base tabular-nums sm:text-sm"
      />
    </label>
  );
}
