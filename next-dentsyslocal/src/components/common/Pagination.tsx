"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Pagination({
  page,
  pageCount,
  total,
  limit,
  noun = "records",
  onPageChange,
}: {
  page: number;
  pageCount: number;
  total: number;
  limit: number;
  /** Plural noun for what is being counted, e.g. "patients". */
  noun?: string;
  onPageChange: (page: number) => void;
}) {
  const first = total === 0 ? 0 : (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-4 sm:px-6">
      {/* Spelled out rather than a bare "1–25 of 14,497", which reads as a
          code to someone who is not used to page numbers. */}
      <p className="text-base text-muted-foreground" aria-live="polite">
        {total === 0
          ? `No ${noun} to show`
          : `Showing ${first.toLocaleString()}–${last.toLocaleString()} of ${total.toLocaleString()} ${noun}`}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          className="h-12 gap-1 px-4 text-base"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="size-5" aria-hidden />
          Back
        </Button>
        <span className="min-w-28 text-center text-base tabular-nums text-muted-foreground">
          Page {page} of {pageCount}
        </span>
        <Button
          variant="outline"
          className="h-12 gap-1 px-4 text-base"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight className="size-5" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
