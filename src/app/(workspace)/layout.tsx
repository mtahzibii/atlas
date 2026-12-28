import { version } from "../../../package.json";
import { WorkspaceShell } from "@/components/workspace-shell";
import { jalaliDate } from "@/lib/date";
import { currentActor } from "@/modules/auth/service";
import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function Layout({ children }: { children: React.ReactNode }) {
  const actor = await currentActor();
  if(!actor) redirect("/login");
  return <WorkspaceShell version={version} date={jalaliDate(new Date())} user={{displayName:actor.displayName,username:actor.username}} visibleMenus={actor.visibleMenus} permissions={actor.permissions}>{children}</WorkspaceShell>;
}
