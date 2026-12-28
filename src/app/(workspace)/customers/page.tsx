import { CustomersWorkspace } from "@/modules/customers/workspace";
import type { Query } from "@/modules/customers/tables";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Query> }) {
  return <CustomersWorkspace params={await searchParams}/>;
}
