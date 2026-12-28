import React, { useMemo, useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Search,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { EmptyState, Skeleton } from "./primitives";
import { Alert } from "./Alert";
import { Button } from "./Button";

export interface ColumnDef<T> {
  key: string;
  header: string;
  sortable?: boolean;
  hideable?: boolean;
  defaultHidden?: boolean;
  align?: "left" | "right" | "center";
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

export function DataTable<T extends { id: string | number }>({
  rows,
  columns,
  loading = false,
  error,
  onRetry,
  emptyTitle = "No records found",
  emptyDescription = "Try adjusting your search or filters.",
  emptyAction,
  searchPlaceholder = "Search…",
  searchFilter,
  filterSlot,
  pageSize = 10,
  selectable = false,
  bulkActions,
  stickyHeader = true,
  caption,
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  filterSlot?: React.ReactNode;
  pageSize?: number;
  selectable?: boolean;
  bulkActions?: (selectedIds: (string | number)[], clear: () => void) => React.ReactNode;
  stickyHeader?: boolean;
  caption?: string;
}) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string | number>>(new Set());
  const [hiddenKeys, setHiddenKeys] = useState<Set<string>>(
    () => new Set(columns.filter((c) => c.defaultHidden).map((c) => c.key))
  );

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hiddenKeys.has(c.key)),
    [columns, hiddenKeys]
  );

  const processed = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = rows;
    if (q && searchFilter) {
      list = rows.filter((r) => searchFilter(r, q));
    }
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col?.sortValue) {
        const fn = col.sortValue;
        list = [...list].sort((a, b) => {
          const av = fn(a);
          const bv = fn(b);
          const cmp =
            typeof av === "number" && typeof bv === "number"
              ? av - bv
              : String(av).localeCompare(String(bv));
          return sortDir === "asc" ? cmp : -cmp;
        });
      }
    }
    return list;
  }, [rows, query, searchFilter, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(processed.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = processed.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key: string) => {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortKey(null);
    }
  };

  const toggleRow = (id: string | number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allPageSelected = pageRows.length > 0 && pageRows.every((r) => selected.has(r.id));
  const toggleAllPage = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPageSelected) pageRows.forEach((r) => next.delete(r.id));
      else pageRows.forEach((r) => next.add(r.id));
      return next;
    });
  };

  const hideableCols = columns.filter((c) => c.hideable !== false);

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          {searchFilter && (
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-muted"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full h-9 rounded-md border border-border-strong bg-surface pl-9 pr-3 text-sm text-fg placeholder:text-fg-muted"
              />
            </div>
          )}
          {filterSlot}
        </div>

        {hideableCols.length > 1 && (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Button variant="outline" size="sm" className="self-start sm:self-auto">
                <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
                Columns
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="z-[100] min-w-[170px] rounded-lg border border-border bg-surface-elevated p-1 shadow-md"
              >
                {hideableCols.map((c) => {
                  const checked = !hiddenKeys.has(c.key);
                  return (
                    <DropdownMenu.CheckboxItem
                      key={c.key}
                      checked={checked}
                      onCheckedChange={(next) => {
                        setHiddenKeys((prev) => {
                          const copy = new Set(prev);
                          if (next) copy.delete(c.key);
                          else if (visibleColumns.length > 1) copy.add(c.key);
                          return copy;
                        });
                      }}
                      className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-fg-secondary cursor-pointer focus:bg-primary-soft focus:text-primary focus:outline-none"
                    >
                      <span className="inline-block w-3.5 text-primary font-bold">
                        {checked ? "✓" : ""}
                      </span>
                      {c.header}
                    </DropdownMenu.CheckboxItem>
                  );
                })}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        )}
      </div>

      {/* Bulk action bar */}
      {selectable && selected.size > 0 && bulkActions && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary-soft px-3.5 py-2 text-sm text-fg">
          <span className="font-medium tabular-nums">{selected.size} selected</span>
          <div className="flex items-center gap-2">
            {bulkActions(Array.from(selected), () => setSelected(new Set()))}
          </div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <Alert
          tone="danger"
          title="Could not load data"
          action={
            onRetry && (
              <Button variant="outline" size="sm" onClick={onRetry}>
                Try again
              </Button>
            )
          }
        >
          {error}
        </Alert>
      )}

      {/* Loading State */}
      {loading && (
        <div className="rounded-lg border border-border bg-surface p-4 flex flex-col gap-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} height={36} />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && pageRows.length === 0 && (
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      )}

      {/* Desktop Table */}
      {!loading && !error && pageRows.length > 0 && (
        <>
          <div className="hidden md:block overflow-x-auto rounded-lg border border-border bg-surface shadow-xs max-h-[540px]">
            <table className="w-full border-collapse text-sm">
              {caption && <caption className="sr-only">{caption}</caption>}
              <thead className={cn(stickyHeader && "sticky top-0 z-10")}>
                <tr>
                  {selectable && (
                    <th className="w-10 px-3 py-2.5 bg-surface-muted border-b border-border">
                      <input
                        type="checkbox"
                        checked={allPageSelected}
                        onChange={toggleAllPage}
                        aria-label="Select all rows on this page"
                      />
                    </th>
                  )}
                  {visibleColumns.map((col) => {
                    const isSorted = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        className={cn(
                          "px-4 py-2.5 bg-surface-muted border-b border-border text-[11px] font-semibold uppercase tracking-wider text-fg-muted whitespace-nowrap",
                          col.align === "right" && "text-right",
                          col.align === "center" && "text-center"
                        )}
                      >
                        {col.sortable && col.sortValue ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(col.key)}
                            className="inline-flex items-center gap-1 bg-transparent border-0 shadow-none p-0 text-[11px] font-semibold uppercase tracking-wider text-fg-muted hover:text-fg"
                          >
                            <span>{col.header}</span>
                            {isSorted ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-primary" aria-hidden="true" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-primary" aria-hidden="true" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-50" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr
                    key={row.id}
                    className={cn(
                      "transition-colors hover:bg-surface-hover",
                      selected.has(row.id) && "bg-primary-soft/50"
                    )}
                  >
                    {selectable && (
                      <td className="px-3 py-3 border-b border-border">
                        <input
                          type="checkbox"
                          checked={selected.has(row.id)}
                          onChange={() => toggleRow(row.id)}
                          aria-label={`Select row ${row.id}`}
                        />
                      </td>
                    )}
                    {visibleColumns.map((col) => (
                      <td
                        key={col.key}
                        className={cn(
                          "px-4 py-3 border-b border-border text-fg align-middle",
                          col.align === "right" && "text-right",
                          col.align === "center" && "text-center"
                        )}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Layout */}
          <div className="md:hidden flex flex-col gap-2.5">
            {pageRows.map((row) => (
              <div
                key={row.id}
                className={cn(
                  "rounded-lg border border-border bg-surface p-3.5 shadow-xs flex flex-col gap-2",
                  selected.has(row.id) && "border-primary bg-primary-soft/40"
                )}
              >
                {selectable && (
                  <label className="flex items-center gap-2 text-xs text-fg-muted">
                    <input
                      type="checkbox"
                      checked={selected.has(row.id)}
                      onChange={() => toggleRow(row.id)}
                    />
                    Select
                  </label>
                )}
                {visibleColumns.map((col) => (
                  <div key={col.key} className="flex items-start justify-between gap-3 text-sm">
                    <span className="text-xs font-medium text-fg-muted shrink-0">{col.header}</span>
                    <div className="text-right min-w-0 text-fg">{col.render(row)}</div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted pt-1">
              <span className="tabular-nums">
                Showing {(safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, processed.length)} of {processed.length}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <span className="px-2 tabular-nums font-medium text-fg">
                  {safePage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
