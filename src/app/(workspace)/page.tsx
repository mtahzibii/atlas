import { version } from "../../../package.json";
import { WorkflowDashboard } from "@/modules/workflow/dashboard";
export default function Home() { return <WorkflowDashboard version={version}/>; }
