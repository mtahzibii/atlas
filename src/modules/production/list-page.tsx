import { listProduction, productionFilters } from "./service";
import { ProductionWorkspace } from "./workspace";

export async function ProductionListPage({ kind, searchParams }: {
  kind: "orders" | "units";
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const input = Object.fromEntries(Object.entries(params)
    .map(([key,value]) => [key, Array.isArray(value) ? value[0] : value])
    .filter(([,value]) => !!value));
  const [list, filters] = await Promise.allSettled([listProduction(kind, input, false, true), productionFilters()]);
  if (list.status === "rejected" || filters.status === "rejected") return <ProductionWorkspace kind={kind}/>;
  return <ProductionWorkspace key={JSON.stringify(input)} kind={kind} initial={{list:list.value, filters:filters.value}}/>;
}
