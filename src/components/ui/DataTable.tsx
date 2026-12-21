import React, { useMemo, useState } from 'react';
import {
  flexRender,
  type RowData,
  type SortingState,
} from '@tanstack/react-table';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { cn } from '../../utils/cn';

interface DataTableProps<TData extends RowData> {
  data: TData[];
  columns: LegacyColumnDef<TData, unknown>[];
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  categories?: string[];
  activeCategory?: string;
  onCategoryChange?: (cat: string) => void;
  pageSize?: number;
  compact?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  headerRight?: React.ReactNode;
}

export function DataTable<TData extends RowData>({
  data,
  columns,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Filter table...',
  categories,
  activeCategory,
  onCategoryChange,
  pageSize = 10,
  compact = false,
  emptyTitle = 'No matching records',
  emptyDescription = 'Try clearing the search query or selecting another category.',
  headerRight,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);

  const table = useLegacyTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: { pageIndex: 0, pageSize },
    },
  });

  const pageCount = table.getPageCount();
  const pageIndex = table.getState().pagination.pageIndex;

  const rowPad = compact ? 'py-2 px-3' : 'py-2.5 px-3.5';

  const hasToolbar =
    onSearchChange !== undefined ||
    (categories && categories.length > 0) ||
    headerRight !== undefined;

  const showingFrom = useMemo(
    () => (data.length === 0 ? 0 : pageIndex * pageSize + 1),
    [data.length, pageIndex, pageSize]
  );
  const showingTo = useMemo(
    () => Math.min(data.length, (pageIndex + 1) * pageSize),
    [data.length, pageIndex, pageSize]
  );

  return (
    <div className="space-y-3">
      {hasToolbar && (
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {categories && categories.length > 0 && onCategoryChange && (
              <div
                className="inline-flex max-w-full overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1 rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-1"
                role="tablist"
                aria-label="Category filter"
              >
                {categories.map((cat) => {
                  const active = activeCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        onCategoryChange(cat);
                        table.setPageIndex(0);
                      }}
                      className={cn(
                        'px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                        active
                          ? 'bg-nm-bg-elevated text-nm-text-primary border border-nm-border'
                          : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
                      )}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSearchChange !== undefined && (
              <div className="relative w-full sm:w-auto">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-nm-text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchValue ?? ''}
                  onChange={(e) => {
                    onSearchChange(e.target.value);
                    table.setPageIndex(0);
                  }}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="h-9 sm:h-8 w-full sm:w-56 rounded-md border border-nm-border bg-nm-bg-secondary pl-8 pr-3 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
                />
              </div>
            )}
            {headerRight}
          </div>
        </div>
      )}

      <div className="overflow-x-auto [-webkit-overflow-scrolling:touch] rounded-md border border-nm-border-subtle bg-nm-bg-card">
        <table className="w-full border-collapse text-left">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="border-b border-nm-border-subtle bg-nm-bg-secondary"
              >
                {headerGroup.headers.map((header, idx) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  const metaAlign = (header.column.columnDef.meta as { align?: string } | undefined)?.align;
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      className={cn(
                        'py-2.5 px-3 sm:px-3.5 text-[11px] font-semibold tracking-[0.03em] uppercase text-nm-text-muted whitespace-nowrap select-none',
                        idx === 0 && 'sticky left-0 z-10 bg-nm-bg-secondary shadow-[1px_0_0_var(--nm-border-subtle)]',
                        metaAlign === 'right' && 'text-right'
                      )}
                    >
                      {canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={cn(
                            'inline-flex items-center gap-1 hover:text-nm-text-primary transition-colors cursor-pointer',
                            metaAlign === 'right' && 'flex-row-reverse'
                          )}
                        >
                          <span>
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                          </span>
                          {sorted === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-nm-green" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown className="h-3 w-3 text-nm-green" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-45" />
                          )}
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-nm-border-subtle">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-10 px-4 text-center">
                  <div className="text-sm font-medium text-nm-text-primary">{emptyTitle}</div>
                  <div className="mt-1 text-xs text-nm-text-muted">{emptyDescription}</div>
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  className="transition-colors hover:bg-nm-bg-elevated/80"
                >
                  {row.getVisibleCells().map((cell, idx) => {
                    const metaAlign = (cell.column.columnDef.meta as { align?: string } | undefined)?.align;
                    return (
                      <td
                        key={cell.id}
                        className={cn(
                          rowPad,
                          'text-[13px] text-nm-text-primary whitespace-nowrap',
                          idx === 0 && 'sticky left-0 z-10 bg-nm-bg-card shadow-[1px_0_0_var(--nm-border-subtle)]',
                          metaAlign === 'right' && 'text-right font-mono tabular-nums'
                        )}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data.length > pageSize && (
        <div className="flex items-center justify-between text-xs text-nm-text-muted">
          <span className="font-mono tabular-nums">
            Showing {showingFrom}–{showingTo} of {data.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              aria-label="Previous page"
              className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded border border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-border disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono tabular-nums text-nm-text-secondary">
              {pageIndex + 1} / {pageCount}
            </span>
            <button
              type="button"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              aria-label="Next page"
              className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded border border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-border disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
