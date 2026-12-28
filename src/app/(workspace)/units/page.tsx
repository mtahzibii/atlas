import { ProductionListPage } from "@/modules/production/list-page";

export default function Page({ searchParams }: PageProps<"/units">) {
  return <ProductionListPage kind="units" searchParams={searchParams}/>;
}
