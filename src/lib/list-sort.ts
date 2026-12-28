export function sortDirection(sort: unknown, field: string) {
  if (sort === field + ".asc") return "asc";
  if (sort === field + ".desc") return "desc";
}

export function nextSort(sort: unknown, field: string) {
  return field + (sortDirection(sort, field) === "asc" ? ".desc" : ".asc");
}
