import { SearchWorkspace } from "@/modules/search/workspace";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) { const q = await searchParams; return <SearchWorkspace initial={Object.fromEntries(Object.entries(q).filter((r): r is [string, string] => typeof r[1] === "string"))}/>; }
