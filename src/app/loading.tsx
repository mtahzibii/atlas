import { WorkspaceFooter } from "@/components/workspace-footer";
import WorkspaceLoader from "./(workspace)/loading";

export default function Loading() {
  return <div className="flex min-h-dvh flex-col">
    <div className="flex-1"><WorkspaceLoader/></div>
    <WorkspaceFooter/>
  </div>;
}
