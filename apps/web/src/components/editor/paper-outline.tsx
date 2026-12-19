"use client";
import { useEffect, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { Editor } from "@tiptap/react";

type Chapter = {
  name: string;
  depth: number;
  position: number;
  visible: boolean;
};

export function PaperOutline({
  editor,
  reveal,
}: {
  editor: Editor;
  reveal: (position: number) => void;
}) {
  const [open, setOpen] = useState(true);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [current, setCurrent] = useState(-1);
  const links = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dom = editor.view.dom;
    const scroller = links.current?.closest<HTMLElement>("[data-paper-scroll]");
    const toolbar = links.current
      ?.closest(".paper-frame")
      ?.querySelector(".paper-tools");
    if (!scroller || !toolbar) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (editor.isDestroyed || !dom.isConnected) return;
      const bounds = scroller.getBoundingClientRect();
      const top = Math.max(
        0,
        bounds.top,
        toolbar.getBoundingClientRect().bottom,
      );
      const bottom = Math.min(window.innerHeight, bounds.bottom);
      const next: Chapter[] = [];
      let previous = -1;
      editor.state.doc.forEach((node, position) => {
        if (node.type.name !== "heading" || node.attrs.level === 1) return;
        const el = editor.view.nodeDOM(position);
        if (!(el instanceof HTMLElement)) return;
        const rect = el.getBoundingClientRect();
        if (rect.height && rect.top < top) previous = next.length;
        next.push({
          name: node.textContent || "Untitled section",
          depth: node.attrs.level,
          position,
          visible: rect.height > 0 && rect.bottom > top && rect.top < bottom,
        });
      });
      const first = next.findIndex((row) => row.visible);
      setCurrent(first < 0 ? previous : first);
      setChapters((old) =>
        old.length === next.length &&
        old.every(
          (row, i) =>
            row.position === next[i].position &&
            row.name === next[i].name &&
            row.depth === next[i].depth &&
            row.visible === next[i].visible,
        )
          ? old
          : next,
      );
    };
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const resize = new ResizeObserver(schedule);
    [dom, scroller, toolbar].forEach((el) => resize.observe(el));
    editor.on("transaction", schedule);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      editor.off("transaction", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [editor]);

  useEffect(() => {
    const list = links.current;
    const active = list?.querySelector<HTMLElement>(
      '[aria-current="location"]',
    );
    if (!list || !active) return;
    const y = active.offsetTop;
    if (
      y < list.scrollTop ||
      y + active.offsetHeight > list.scrollTop + list.clientHeight
    )
      list.scrollTop = y - list.clientHeight / 2;
  }, [current, open]);

  const Icon = open ? PanelLeftClose : PanelLeftOpen;
  return (
    <nav aria-label="Paper outline" className="paper-contents" data-open={open}>
      <button
        type="button"
        className="paper-toggle"
        title={open ? "Collapse contents" : "Expand contents"}
        aria-label="Toggle contents"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open && <span>Contents</span>}
        <Icon size={17} aria-hidden />
      </button>
      <div className="paper-links" ref={links}>
        {chapters.map(({ name, depth, position, visible }, i) => (
          <button
            type="button"
            key={i}
            title={name}
            aria-label={name}
            aria-current={current === i ? "location" : undefined}
            data-visible={visible}
            className="paper-jump"
            style={open ? { paddingLeft: 8 + 10 * (depth - 2) } : undefined}
            onClick={() => reveal(position)}
          >
            {open ? name : <span aria-hidden className="paper-mark" />}
          </button>
        ))}
      </div>
    </nav>
  );
}
