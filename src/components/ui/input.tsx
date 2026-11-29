import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils";
import { controlClass } from "./design";
export function Input({ className, ...props }: ComponentPropsWithRef<"input">) { return <input className={cn(controlClass, className)} {...props} />; }
