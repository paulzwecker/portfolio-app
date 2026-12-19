"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { Code, Eye, PenLine, Upload } from "lucide-react";
import { MarkdownDocument } from "./markdown-document";
import { Button } from "@/components/ui/button";

const PaperWrite = dynamic(() => import("./paper-write"), { ssr: false });
const BlockEditor = dynamic(() => import("./block-editor"), {
  ssr: false,
  loading: () => (
    <p className="min-h-64 p-4 text-muted-foreground">Loading editor…</p>
  ),
});
const modes = { Write: PenLine, Markdown: Code, Preview: Eye };
type Mode = keyof typeof modes;
export function MarkdownEditor({
  value,
  onChange,
  onImportDocument,
  disabled = false,
  label,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  onImportDocument?: (markdown: string) => void;
  disabled?: boolean;
  label: string;
  maxLength: number;
}) {
  const [mode, setMode] = useState<Mode>("Write");
  const fileInput = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState("");
  async function importMarkdown(file: File) {
    setImportError("");
    try {
      if (file.size > (onImportDocument ? 512000 : maxLength * 4))
        throw Error();
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (text.startsWith("<!-- portfolio-thesis") && !text.includes("\0")) {
        if (onImportDocument) onImportDocument(text);
        else
          setImportError(
            "Open the matching company thesis to import this document.",
          );
        return;
      }
      if (!text.trim() || text.length > maxLength || text.includes("\0"))
        throw Error();
      if (
        value.trim() &&
        !window.confirm(
          "Replace your draft text with this Markdown file? Other sections and published versions stay unchanged.",
        )
      )
        return;
      setMode("Markdown");
      onChange(text);
    } catch {
      setImportError(
        "Choose a non-empty UTF-8 Markdown file within the character limit.",
      );
    }
  }
  const over = value.length > maxLength;
  return (
    <div className="min-w-0 rounded-xl border bg-card font-normal focus-within:border-ring">
      <div
        role="group"
        aria-label="Document view"
        className="flex flex-wrap gap-1 border-b p-1.5"
      >
        {(Object.keys(modes) as Mode[]).map((name) => {
          const Icon = modes[name];
          return (
            <Button
              key={name}
              type="button"
              className="min-h-10 flex-1 gap-1 px-1 text-xs sm:flex-none sm:gap-2 sm:px-3 sm:text-sm"
              variant={mode === name ? "default" : "ghost"}
              aria-pressed={mode === name}
              onClick={() => setMode(name)}
            >
              <Icon className="hidden sm:block" />
              {name}
            </Button>
          );
        })}
        <input
          hidden
          ref={fileInput}
          type="file"
          accept=".md,.markdown,text/markdown"
          aria-label="Markdown file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importMarkdown(file);
          }}
        />
        <Button
          type="button"
          className="ml-auto px-2"
          variant="ghost"
          title="Import Markdown"
          aria-label="Import Markdown"
          onClick={() => fileInput.current?.click()}
        >
          <Upload />
          <span className="hidden sm:inline">Import</span>
        </Button>
      </div>
      {importError && (
        <p role="alert" className="p-3 text-destructive">
          {importError}
        </p>
      )}
      {mode === "Write" ? (
        label === "Investment paper" ? (
          <PaperWrite {...{ value, disabled, onChange }} />
        ) : (
          <BlockEditor {...{ value, label, disabled, onChange }} />
        )
      ) : mode === "Markdown" ? (
        <textarea
          className="block field-sizing-content min-h-72 w-full resize-y bg-transparent p-4 font-mono text-base leading-6 outline-none sm:text-sm"
          aria-label={label + " Markdown"}
          placeholder="Write or paste Markdown…"
          disabled={disabled}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <div className="min-h-64 p-4">
          {value.trim() ? (
            <MarkdownDocument value={value} />
          ) : (
            <p className="text-muted-foreground">Nothing to preview yet.</p>
          )}
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
        <span>
          {mode === "Write"
            ? label === "Investment paper"
              ? "Edit your title directly. Type / on a blank line for components."
              : "Type / for headings, lists and tables."
            : mode === "Markdown"
              ? "Paste a document or edit the source."
              : "Published view"}
        </span>
        <span
          className={over ? "text-destructive" : ""}
          role={over ? "alert" : undefined}
        >
          {value.length.toLocaleString("en-US")} /{" "}
          {maxLength.toLocaleString("en-US")}
        </span>
      </div>
    </div>
  );
}
