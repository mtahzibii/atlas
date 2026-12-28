import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { nextSort, sortDirection } from "@/lib/list-sort";

type Props = {
  label: string;
  field?: string;
  sort?: string;
  className?: string;
} & ({ onSort: (sort: string) => void } | { href: string });

export function SortHeading(props: Props) {
  const { field, label, sort, className = "p-3" } = props;
  if (!field) return <th scope="col" className={className}>{label}</th>;
  const direction = sortDirection(sort, field);
  const next = nextSort(sort, field);
  const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowUpDown;
  const title = label + (direction === "asc" ? "، مرتب‌سازی از زیاد به کم" : "، مرتب‌سازی از کم به زیاد");
  const action = {
    title, "aria-label": title,
    className: "inline-flex min-h-8 items-center gap-1.5 rounded hover:text-primary focus-visible:outline-2 " + (direction ? "text-primary" : ""),
    children: <>{label}<Icon size={15} aria-hidden className="shrink-0"/></>,
  };
  if ("href" in props) {
    const url = new URL(props.href, "https://atlas.invalid");
    url.searchParams.set("sort", next);
    url.searchParams.set("page", "1");
    return <th scope="col" className={className} aria-sort={ariaSort(direction)}>
      <Link href={url.pathname + url.search} {...action}/>
    </th>;
  }
  return <th scope="col" className={className} aria-sort={ariaSort(direction)}>
    <button type="button" onClick={() => props.onSort(next)} {...action}/>
  </th>;
}

function ariaSort(direction?: string) {
  return direction === "asc" ? "ascending" : direction === "desc" ? "descending" : undefined;
}
