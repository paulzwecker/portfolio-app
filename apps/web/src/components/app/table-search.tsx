"use client";

import { useRef } from "react";
import { Search, X } from "lucide-react";

export function TableSearch({
  label,
  placeholder,
  value,
  onChange,
  resultCount,
  totalCount,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  resultCount: number;
  totalCount: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="min-w-0">
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          ref={input}
          aria-label={label}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="min-h-10 w-full rounded-lg border border-input bg-card py-2 pl-9 pr-11 text-sm text-foreground placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
            className="absolute inset-y-0 right-0 grid min-w-10 place-items-center rounded text-muted-foreground hover:text-foreground"
          >
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>
      <p
        role="status"
        aria-live="polite"
        className={value ? "mt-1 text-xs text-muted-foreground" : "sr-only"}
      >
        {resultCount} of {totalCount} rows shown
      </p>
    </div>
  );
}
