"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";

const destinations = {
  orders: ["/orders", "بازگشت به فهرست سفارش‌ها"],
  units: ["/units", "بازگشت به فهرست دستگاه‌ها"],
  customers: ["/customers", "بازگشت به فهرست مشتریان"],
  documents: ["/documents?tab=manuals", "بازگشت به راهنماهای فنی"],
} as const;

export function WorkspaceRecoveryLink({ missing = false }: { missing?: boolean }) {
  const [section, detail] = (usePathname() ?? "").split("/").slice(1);
  const parent = Object.hasOwn(destinations, section) ? destinations[section as keyof typeof destinations] : null;
  const [href, label] = parent && (detail || missing) ? parent : ["/", "بازگشت به داشبورد"];
  return <Button asChild variant={missing?"default":"outline"}><Link href={href}>{label}</Link></Button>;
}
