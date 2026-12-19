"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { InvestmentThesisRevision } from "@/lib/domain-contracts";
import { MarkdownDocument } from "./markdown-document";
import { headings } from "./paper";

export function PaperIntroduction({
  name,
  revision,
}: {
  name: string;
  revision: InvestmentThesisRevision;
}) {
  return (
    <PaperContents
      value={[
        (revision.thesis_statement?.startsWith("# ")
          ? ""
          : "# " + name + "\n\n") + (revision.thesis_statement ?? ""),
        revision.rationale && "## Rationale\n\n" + revision.rationale,
        revision.uncertainty && "## Thesis breakers\n\n" + revision.uncertainty,
      ]
        .filter(Boolean)
        .join("\n\n")}
    />
  );
}
export function PaperReader({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<
    { target: HTMLElement; text: string; depth: number }[]
  >([]);
  const [active, select] = useState(0);
  useEffect(() => {
    const root = ref.current!;
    const rows = Array.from(
      root.querySelectorAll<HTMLElement>(
        "summary[data-chapter],h1,h2,h3,h4,h5,h6",
      ),
    ).map((target) => ({
      target,
      text: target.textContent ?? "",
      depth: Number(target.dataset.chapter ?? target.tagName.slice(1)),
    }));
    setItems(rows);
    let frame = 0;
    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const index = rows.findLastIndex(
          ({ target }) =>
            target.getClientRects().length &&
            target.getBoundingClientRect().top <=
              Math.max(180, window.innerHeight * 0.26),
        );
        select(Math.max(index, 0));
      });
    }
    update();
    window.addEventListener("scroll", update, true);
    root.addEventListener("toggle", update, true);
    return () => {
      window.removeEventListener("scroll", update, true);
      root.removeEventListener("toggle", update, true);
      cancelAnimationFrame(frame);
    };
  }, [children]);
  function jump(target: HTMLElement) {
    let node = target.closest("details");
    while (node) {
      node.open = true;
      node = node.parentElement?.closest("details") ?? null;
    }
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }
  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(11rem,1fr)_minmax(0,74ch)_minmax(0,0.5fr)]">
      <nav
        aria-label="Paper contents"
        className="min-w-0 text-sm lg:sticky lg:top-32 lg:max-h-[calc(100dvh-10rem)] lg:overflow-auto"
      >
        <strong className="mb-2 block text-xs uppercase tracking-widest text-muted-foreground">
          Contents
        </strong>
        <div className="flex gap-1 overflow-x-auto lg:block">
          {items.map(({ text, target, depth }, i) => (
            <button
              type="button"
              key={i}
              aria-current={active === i ? "location" : undefined}
              className="block shrink-0 rounded-md py-2 pr-2 text-left text-muted-foreground hover:bg-muted aria-current:bg-primary/10 aria-current:text-primary lg:w-full lg:[overflow-wrap:anywhere]"
              style={{ paddingLeft: 10 + Math.max(depth - 2, 0) * 12 }}
              onClick={() => jump(target)}
            >
              {text}
            </button>
          ))}
        </div>
      </nav>
      <div
        ref={ref}
        className="min-w-0 [&_:is(summary,h1,h2,h3,h4,h5,h6)]:scroll-mt-40"
      >
        {children}
      </div>
    </div>
  );
}
export function PaperContents({ value }: { value: string }) {
  const rows = headings(value);
  function section(start: number, end: number, level: number) {
    const children = rows.filter(
      (h) => h.start >= start && h.start < end && h.level > level,
    );
    const depth = Math.min(...children.map((h) => h.level));
    const nodes = children.filter((h) => h.level === depth);
    return (
      <>
        <MarkdownDocument value={value.slice(start, nodes[0]?.start ?? end)} />
        {nodes.map((h, i) => (
          <details key={h.start} open className="mt-5">
            <summary
              data-chapter={h.level}
              className="mb-3 cursor-pointer text-lg font-semibold"
            >
              {h.name}
            </summary>
            {section(h.end, nodes[i + 1]?.start ?? end, h.level)}
          </details>
        ))}
      </>
    );
  }
  return (
    <div className="mx-auto max-w-[74ch] py-5 text-base">
      {section(0, value.length, 1)}
    </div>
  );
}
