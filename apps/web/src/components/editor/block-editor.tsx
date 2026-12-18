"use client";

import { useState, useSyncExternalStore } from "react";
import {
  BlockNoteEditor,
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultStyleSpecs,
} from "@blocknote/core";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import "./block-editor.css";

// Restrict the Watchlist editor to content that can travel as Markdown.
// No upload provider, application-specific valuation blocks or remote media.
const {
  paragraph,
  heading,
  bulletListItem,
  numberedListItem,
  checkListItem,
  quote,
  table,
  codeBlock,
  divider,
} = defaultBlockSpecs;
const { bold, italic, strike, code } = defaultStyleSpecs;
const schema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph,
    heading,
    bulletListItem,
    numberedListItem,
    checkListItem,
    quote,
    table,
    codeBlock,
    divider,
  },
  styleSpecs: { bold, italic, strike, code },
});
const links = { isValidLink: (url: string) => /^https?:\/\//i.test(url) };
function observeTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

export default function BlockEditor({
  value,
  onChange,
  label,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled: boolean;
}) {
  const dark = useSyncExternalStore(
    observeTheme,
    () => document.documentElement.dataset.theme === "dark",
    () => false,
  );
  // Parse only on entry. Updating the initial blocks after a keystroke would
  // reset selection and undo history. Merely opening a draft never converts it.
  const [initialContent] = useState(() => {
    if (!value.trim()) return undefined;
    const parser = BlockNoteEditor.create({ schema, links });
    const blocks = parser.tryParseMarkdownToBlocks(value);
    return blocks.length ? blocks : undefined;
  });
  const editor = useCreateBlockNote({
    schema,
    links,
    initialContent,
    domAttributes: {
      editor: {
        "aria-label": label,
        role: "textbox",
        "aria-multiline": "true",
      },
    },
  });
  return (
    <div className="document-blocks">
      <BlockNoteView
        editor={editor}
        editable={!disabled}
        theme={dark ? "dark" : "light"}
        onChange={() => onChange(editor.blocksToMarkdownLossy())}
      />
    </div>
  );
}
