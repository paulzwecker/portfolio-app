"use client";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import "./alternative-resources.css";

// In both the inspector and an assistant draft, order is the tie-breaker.
// An empty list means no alternative. Inheritance is controlled by the caller.
export function AlternativeResources({
  options,
  preferred,
  value,
  save,
  label = "Add alternative",
}: {
  options: { id: string; name: string }[];
  preferred?: string;
  value: string[];
  save: (list: string[]) => void;
  label?: string;
}) {
  const selected = new Set([preferred, ...value]);
  const names = new Map(options.map((option) => [option.id, option.name]));
  const available = options.filter((option) => !selected.has(option.id));
  const full = value.length >= 128;
  function move(i: number, j: number) {
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  }
  return (
    <div className="vr-alternatives">
      <label>
        {label}
        <select
          aria-label={label}
          value=""
          disabled={full || !available.length || !preferred}
          onChange={(e) => {
            if (e.target.value) save([...value, e.target.value]);
          }}
        >
          <option value="">
            {!preferred
              ? "Choose a resource first"
              : full
                ? "Limit reached"
                : available.length
                  ? "Choose a resource…"
                  : "No other resources"}
          </option>
          {available.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {!!value.length && (
        <ol aria-label="Alternative resources in order">
          {value.map((id, i) => {
            const name = names.get(id) ?? "Missing resource";
            return (
              <li key={id}>
                <span>
                  {i + 1} · {name}
                </span>
                {value.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={!i}
                      aria-label={"Move up · " + name}
                      onClick={() => move(i, i - 1)}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      disabled={i === value.length - 1}
                      aria-label={"Move down · " + name}
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown size={16} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  aria-label={"Remove alternative · " + name}
                  onClick={() => save(value.filter((_, n) => n !== i))}
                >
                  <X size={16} />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <small>
        Try the preferred resource first, then each alternative in order. If all
        are busy, wait.
      </small>
    </div>
  );
}
