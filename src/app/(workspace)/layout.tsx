import { WorkspaceShell } from "@/components/workspace-shell";
import { jalaliDate } from "@/lib/date";
export const dynamic = "force-dynamic";
export default function Layout({ children }: { children: React.ReactNode }) { return <WorkspaceShell date={jalaliDate(new Date())}>{children}</WorkspaceShell>; }
