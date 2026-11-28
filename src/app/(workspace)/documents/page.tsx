import { DocumentWorkspace } from "@/modules/documents/workspace";
export default async function Page({ searchParams }: { searchParams: Promise<{ document?: string }> }) { const q = await searchParams; return <DocumentWorkspace initialDocument={typeof q.document === "string" ? q.document : ""}/>; }
