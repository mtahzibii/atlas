import Link from "next/link";
import { DocumentWorkspace } from "@/modules/documents/workspace";
import { ManualLibrary } from "@/modules/documents/manual-library";

export default async function Page({ searchParams }: {
  searchParams: Promise<{ document?: string; tab?: string; guide?: string; q?: string; revision?: string }>;
}) {
  const params = await searchParams;
  if (params.document || params.tab==="files") return <div className="space-y-4">
    <Link href="/documents?tab=manuals" className="inline-flex py-2 text-sm font-medium text-primary hover:underline">بازگشت به راهنماهای فنی</Link>
    <DocumentWorkspace/>
  </div>;
  return <ManualLibrary guide={typeof params.guide === "string" ? params.guide : ""} query={typeof params.q === "string" ? params.q.trim() : ""} revision={params.revision}/>;
}
