import { persianDigits } from "@/lib/date";

export function FilterSummary({ filters }: { filters: Record<string, string> }) {
  const count = Object.values(filters).filter(value => value.trim()).length;
  return <div role="status" className={count ? "flex flex-wrap items-center gap-2 text-xs text-muted-foreground" : "sr-only"}>
    {count ? <><span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">{persianDigits(count)} فیلتر فعال</span>
      {filters.q && <span className="min-w-0 break-all">جست‌وجو: <bdi>{filters.q}</bdi></span>}</> : "هیچ فیلتری فعال نیست."}
  </div>;
}
