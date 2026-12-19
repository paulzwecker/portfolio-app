"use client";
import { useState, useRef, useEffect } from "react";
import {
  EditorContent,
  useEditor,
  ReactNodeViewRenderer,
  NodeViewWrapper,
  NodeViewContent,
  type NodeViewProps,
} from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { CodeBlock } from "@tiptap/extension-code-block";
import { Markdown } from "@tiptap/markdown";
import { TableKit } from "@tiptap/extension-table";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { ChartNoAxesCombined, Undo, Redo } from "lucide-react";
import { PaperFigure, FigurePicker } from "./paper-figures";
import { PaperOutline } from "./paper-outline";
import { parseFigure } from "./paper";
import "./paper.css";

function CodeView({ node, editor, deleteNode, getPos }: NodeViewProps) {
  const [edit, show] = useState(false);
  if (node.attrs.language !== "portfolio")
    return (
      <NodeViewWrapper as="pre">
        <NodeViewContent />
      </NodeViewWrapper>
    );
  return (
    <NodeViewWrapper contentEditable={false}>
      <PaperFigure raw={node.textContent} />
      <div className="-mt-3 flex gap-4 text-xs text-primary">
        <button type="button" onClick={() => show(true)}>
          Edit component
        </button>
        <button type="button" onClick={deleteNode}>
          Remove
        </button>
      </div>
      {edit && (
        <FigurePicker
          initial={parseFigure(node.textContent)}
          close={() => show(false)}
          insert={(text) => {
            const pos = getPos();
            if (pos !== undefined)
              editor.commands.insertContentAt(
                { from: pos, to: pos + node.nodeSize },
                block(text),
              );
            show(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}
function block(text: string) {
  return {
    type: "codeBlock",
    attrs: { language: "portfolio" },
    content: [{ type: "text", text }],
  };
}
const fold = new PluginKey<number[]>("paper-fold");
const chapters = Extension.create({
  name: "paperChapters",
  addProseMirrorPlugins() {
    return [
      new Plugin<number[]>({
        key: fold,
        state: {
          init: () => [],
          apply(tr, prior) {
            const toggle = tr.getMeta(fold);
            if (toggle?.reveal !== undefined) {
              // Open only the selected chapter and its parents. Keep unrelated folds.
              const parents: number[] = [];
              tr.doc.forEach((node, pos) => {
                if (pos > toggle.reveal || node.type.name !== "heading") return;
                parents.length = node.attrs.level;
                parents[node.attrs.level] = pos;
              });
              return prior.filter((pos) => !parents.includes(pos));
            }
            if (typeof toggle === "number")
              return prior.includes(toggle)
                ? prior.filter((v) => v !== toggle)
                : [...prior, toggle];
            if (tr.selectionSet) return [];
            return prior
              .map((v) => tr.mapping.map(v))
              .filter(
                (v) =>
                  v <= tr.doc.content.size &&
                  tr.doc.nodeAt(v)?.type.name === "heading",
              );
          },
        },
        props: {
          decorations(state) {
            const decorations: Decoration[] = [],
              closed = fold.getState(state) ?? [];
            let hidden = Infinity;
            state.doc.forEach((node, pos) => {
              const depth =
                node.type.name === "heading" ? Number(node.attrs.level) : 100;
              if (depth <= hidden && depth < 100) hidden = Infinity;
              if (hidden !== Infinity) {
                decorations.push(
                  Decoration.node(pos, pos + node.nodeSize, {
                    style: "display:none",
                  }),
                );
                return;
              }
              if (depth === 100 || depth === 1) return;
              const collapsed = closed.includes(pos);
              if (collapsed) hidden = depth;
              decorations.push(
                Decoration.widget(
                  pos + 1,
                  (view) => {
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "paper-fold";
                    btn.textContent = collapsed ? "▸" : "▾";
                    btn.setAttribute("aria-expanded", String(!collapsed));
                    btn.setAttribute(
                      "aria-label",
                      (collapsed ? "Expand " : "Collapse ") + node.textContent,
                    );
                    btn.onmousedown = (e) => e.preventDefault();
                    btn.onclick = () =>
                      view.dispatch(view.state.tr.setMeta(fold, pos));
                    return btn;
                  },
                  { side: -1, stopEvent: () => true },
                ),
              );
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
const extensions = [
  StarterKit.configure({
    codeBlock: false,
    link: {
      openOnClick: false,
      autolink: false,
      isAllowedUri: (url) => /^https?:\/\//i.test(url),
    },
  }),
  CodeBlock.extend({
    addNodeView() {
      return ReactNodeViewRenderer(CodeView);
    },
  }),
  TableKit,
  Markdown,
  chapters,
];
export default function PaperWrite({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const [picker, show] = useState(false);
  const last = useRef(value);
  const editor = useEditor({
    extensions,
    immediatelyRender: false,
    contentType: "markdown",
    content: value.replaceAll("<", "&lt;"),
    editable: !disabled,
    editorProps: {
      attributes: { class: "paper-prose", "aria-label": "Investment paper" },
      handleKeyDown(view, e) {
        if (e.key === "/" && !view.state.selection.$from.parent.content.size) {
          show(true);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      last.current = editor.getMarkdown();
      onChange(last.current);
    },
  });
  useEffect(() => {
    if (editor && last.current !== value) {
      last.current = value;
      editor.commands.setContent(value.replaceAll("<", "&lt;"), {
        contentType: "markdown",
        emitUpdate: false,
      });
    }
  }, [editor, value]);
  if (!editor) return <p className="p-6">Opening paper…</p>;
  return (
    <div className="paper-frame">
      <PaperOutline
        editor={editor}
        reveal={(position) => {
          const view = editor.view;
          view.dispatch(view.state.tr.setMeta(fold, { reveal: position }));
          const target = view.nodeDOM(position);
          if (target instanceof HTMLElement)
            target.scrollIntoView({ block: "center" });
        }}
      />
      <div className="min-w-0 flex-1">
        <div className="paper-tools">
          <button
            type="button"
            onClick={() => show(true)}
            className="flex items-center gap-1 text-primary"
          >
            <ChartNoAxesCombined size={16} /> Component
          </button>
          <button
            type="button"
            aria-label="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <b>B</b>
          </button>
          <button
            type="button"
            aria-label="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <i>I</i>
          </button>
          {([2, 3] as const).map((level) => (
            <button
              type="button"
              key={level}
              onClick={() =>
                editor.chain().focus().toggleHeading({ level }).run()
              }
            >
              H{level}
            </button>
          ))}
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            List
          </button>
          <button
            type="button"
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
          >
            Table
          </button>
          <button
            type="button"
            aria-label="Undo"
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo size={15} />
          </button>
          <button
            type="button"
            aria-label="Redo"
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo size={15} />
          </button>
        </div>
        <EditorContent editor={editor} />
      </div>
      {picker && (
        <FigurePicker
          close={() => show(false)}
          insert={(text) => {
            editor
              .chain()
              .focus()
              .insertContent([block(text), { type: "paragraph" }])
              .run();
            show(false);
          }}
        />
      )}
    </div>
  );
}
