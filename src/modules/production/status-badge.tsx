import type { ReactNode } from "react";
import { Badge } from "@/components/ui/design";
import { orderStatusNames, unitStatusNames, type unitStatuses } from "./policy";

const colors: Record<(typeof unitStatuses)[number] | "COMPLETED", string> = {
  WAITING: "bg-slate-100 text-slate-700",
  IN_PRODUCTION: "bg-blue-50 text-blue-800",
  PAUSED: "bg-amber-100 text-amber-900",
  CANCELLED: "bg-red-100 text-red-800",
  WAREHOUSE: "bg-violet-100 text-violet-800",
  DELIVERED: "bg-emerald-50 text-emerald-800",
  RETURNED: "bg-pink-100 text-pink-800",
  COMPLETED: "bg-teal-100 text-teal-900",
};

export function ProductionStatus({ status, children, order = false }: {
  status: string; children?: ReactNode; order?: boolean;
}) {
  const names = order ? orderStatusNames : unitStatusNames;
  const color = Object.hasOwn(colors, status) ? colors[status as keyof typeof colors] : undefined;
  return <Badge className={color} pulse={!order && (status === "IN_PRODUCTION" || status === "WAITING")}>
    {children ?? names[status] ?? status}
  </Badge>;
}
