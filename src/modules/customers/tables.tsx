import { SortHeading } from "@/components/ui/sort-heading";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/design";


export type Query = Record<string, string | string[] | undefined>;

export function pageNumber(value: Query[string]) {
  const page = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : 1;
  return Math.min(100000, Math.max(1, page));
}

export function CustomerStatus({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "neutral"}>{active ? "فعال" : "غیرفعال"}</Badge>;
}

export function CustomerTable({ title, columns, empty, children, sorting }: {
  title: string;
  columns: string[];
  sorting?: { sort: string; href: string; fields: Record<string, string> };
  empty: string;
  children?: ReactNode[];
}) {
  return (
    <div className="atlas-table-region overflow-x-auto rounded-xl border border-border" role="region" aria-label={title} tabIndex={0}>
      <table className="w-full text-right text-sm">
        <caption className="sr-only">{title}</caption>
        <thead><tr>{columns.map(column => <SortHeading key={column} label={column} className="px-4 py-3" field={sorting?.fields[column]} sort={sorting?.sort} href={sorting?.href ?? ""}/>)}</tr></thead>
        <tbody className="divide-y divide-border [&_td]:px-4 [&_td]:py-3">
          {children?.length ? children : <tr><td colSpan={columns.length} className="py-8! text-center text-muted-foreground">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

