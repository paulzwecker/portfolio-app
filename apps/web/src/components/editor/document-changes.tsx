import { diffWordsWithSpace } from "diff";

// Keep comparisons bounded. A full rewrite falls back to the two exact texts.
export function DocumentChanges({
  before,
  after,
}: {
  before: string;
  after: string;
}) {
  const changes = diffWordsWithSpace(before, after, { maxEditLength: 500 }) ?? [
    { value: before, removed: true, added: false },
    { value: after, removed: false, added: true },
  ];
  // Display complete sentences separately for short excerpts. For long documents
  // keep surrounding context close to the edit and collapse unchanged passages.
  const short = before.length + after.length <= 500;
  return (
    <span className="block min-w-0 space-y-1 text-sm leading-5">
      {(short ? ["before", "after"] : ["both"]).map((side) => {
        if ((side === "before" && !before) || (side === "after" && !after))
          return null;
        return (
          <span className="flex gap-1.5" key={side}>
            {side === "before" && (
              <span className="font-bold text-negative">
                −<span className="sr-only">Before</span>
              </span>
            )}
            {side === "after" && (
              <span className="font-bold text-positive">
                +<span className="sr-only">After</span>
              </span>
            )}
            <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
              {changes.map(({ added, removed, value }, i) => {
                if (removed)
                  return side === "after" ? null : (
                    <del
                      key={i}
                      className="rounded-sm bg-negative/10 text-negative"
                    >
                      {value}
                    </del>
                  );
                if (added)
                  return side === "before" ? null : (
                    <ins
                      key={i}
                      className="rounded-sm bg-positive/10 text-positive [del+&]:ml-1"
                    >
                      {value}
                    </ins>
                  );
                if (!short && value.length > 340)
                  return (
                    <span key={i} className="text-muted-foreground">
                      {i > 0 ? value.slice(0, 120) : ""} …{" "}
                      {i < changes.length - 1 ? value.slice(-120) : ""}
                    </span>
                  );
                return value;
              })}
            </span>
          </span>
        );
      })}
    </span>
  );
}
