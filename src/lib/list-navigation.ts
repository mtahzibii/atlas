const listPaths = new Set(["/orders", "/units", "/customers", "/tested-parts", "/search", "/documents", "/checklists", "/reports"]);

export function safeListHref(value: string | null): string | null {
  if (value === "/catalog?tab=customers") return value;
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  const path = value.split(/[?#]/, 1)[0];
  return listPaths.has(path) || /^\/(?:customers|orders)\/[a-f0-9-]{36}$/i.test(path) ? value : null;
}

export function detailHref(href: string, returnTo: string) {
  const url = new URL(href, "https://atlas.invalid");
  if (safeListHref(returnTo)) url.searchParams.set("returnTo", returnTo);
  return url.pathname + url.search + url.hash;
}

export function listHref(path: string, params: URLSearchParams) {
  const query = params.toString();
  return query ? path + "?" + query : path;
}
