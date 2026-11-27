import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils";
export function Input({ className, ...props }: ComponentPropsWithRef<"input">) { return <input className={cn("min-h-11 w-full rounded-xl border border-border bg-card px-3 text-base", className)} {...props} />; }
