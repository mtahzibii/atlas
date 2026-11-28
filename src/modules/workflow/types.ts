import type { unitWorkflow, templateOptions, dashboard } from "./service";
import type { JsonDates } from "@/modules/assembly/types";
export type WorkflowData = JsonDates<Awaited<ReturnType<typeof unitWorkflow>>>;
export type Step = WorkflowData["runs"][number]["steps"][number];
export type TemplateOptions = JsonDates<Awaited<ReturnType<typeof templateOptions>>>;
export type DashboardData = Awaited<ReturnType<typeof dashboard>>;
