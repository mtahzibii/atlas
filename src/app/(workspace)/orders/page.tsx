import { ProductionListPage } from "@/modules/production/list-page";

export default function Page({ searchParams }: PageProps<"/orders">) {
  return <ProductionListPage kind="orders" searchParams={searchParams}/>;
}
