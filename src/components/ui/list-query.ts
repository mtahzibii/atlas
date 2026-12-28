"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { readPageSize, type PageSize } from "@/lib/pagination";
import { listHref } from "@/lib/list-navigation";

const identity = <T>(value: T): T => value;

export function useListQuery<Filters extends Record<string, string>>(defaults: Filters, toDraft: (filters: Filters) => Filters = identity) {
  const pathname = usePathname();
  const search = useSearchParams();
  const values = new URLSearchParams();
  for (const [key, fallback] of Object.entries(defaults)) {
    values.set(key, search.get(key) ?? fallback);
  }
  const filterKey = values.toString();
  const applied = useMemo(() => Object.fromEntries(new URLSearchParams(filterKey)) as Filters, [filterKey]);
  const [draft, setDraft] = useState(() => toDraft(applied));
  useEffect(() => setDraft(toDraft(applied)), [applied, toDraft]);
  const rawPage = Number(search.get("page") ?? 1);
  const page = Number.isSafeInteger(rawPage) && rawPage >= 1 && rawPage <= 100000 ? rawPage : 1;
  const pageSize = readPageSize(search.get("pageSize"));
  const currentHref = listHref(pathname, new URLSearchParams(search.toString()));

  const sort = search.get("sort") ?? "";
  function update(filters: Filters, nextPage: number, size: PageSize, nextSort = sort) {
    const next = new URLSearchParams(window.location.search);
    if (nextSort) next.set("sort", nextSort);
    else next.delete("sort");
    for (const [key, value] of Object.entries(filters)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.set("page", String(nextPage));
    next.set("pageSize", String(size));
    window.history.replaceState(null, "", listHref(pathname, next));
  }

  return {
    applied, draft, setDraft, page, pageSize, currentHref,
    sort, setSort: (value: string) => update(applied, 1, pageSize, value),
    apply: (filters: Filters) => { setDraft(toDraft(filters)); update(filters, 1, pageSize); },
    setPage: (value: number) => update(applied, value, pageSize),
    setPageSize: (size: PageSize) => update(applied, 1, size),
  };
}
