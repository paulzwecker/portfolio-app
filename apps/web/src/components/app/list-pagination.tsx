"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type ListPosition = { scope: string; page: number };

export function useListPage<T>(
  items: T[],
  scope = "",
  pageSize = 5,
  savedPosition?: readonly [ListPosition, (position: ListPosition) => void],
) {
  const local = useState({ scope, page: 0 });
  const [position, setPosition] = savedPosition ?? local;
  const pages = Math.ceil(items.length / pageSize);
  const page = Math.max(
    0,
    Math.min(position.scope === scope ? position.page : 0, pages - 1),
  );
  const start = page * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total: items.length,
    start,
    page,
    pages,
    setPage: (next: number) => setPosition({ scope, page: next }),
  };
}

export function ListPagination({
  list,
  label,
}: {
  list: ReturnType<typeof useListPage>;
  label: string;
}) {
  if (list.pages <= 1) return null;
  return (
    <nav
      aria-label={label + " pages"}
      className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2"
    >
      <span
        aria-live="polite"
        aria-atomic="true"
        className="mr-auto text-xs text-muted-foreground tabular-nums"
      >
        {list.start + 1}–{list.start + list.items.length} of {list.total}
      </span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={list.page === 0}
        aria-label={"Previous " + label}
        onClick={() => list.setPage(list.page - 1)}
      >
        Previous
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={list.page >= list.pages - 1}
        aria-label={"Next " + label}
        onClick={() => list.setPage(list.page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
