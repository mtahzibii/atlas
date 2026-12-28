import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const controlClass = "min-h-11 w-full min-w-0 rounded-lg border border-border bg-card px-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground hover:border-primary/40 focus:border-primary/60 focus:ring-2 focus:ring-primary/10 focus:outline-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-invalid:border-danger aria-invalid:ring-danger/10";
export const fieldClass = "grid min-w-0 gap-1.5 text-sm";
export function Badge({children, pulse = false, tone = "neutral", className}: {children: ReactNode; className?: string; pulse?: boolean; tone?: "neutral"|"success"|"warning"|"danger"|"brand"}) {
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium", {neutral:"bg-muted text-muted-foreground",success:"bg-emerald-50 text-emerald-800",warning:"bg-amber-50 text-amber-800",danger:"bg-rose-50 text-rose-800",brand:"bg-primary/10 text-primary"}[tone], className)}><span aria-hidden className={cn("size-1.5 rounded-full bg-current", pulse && "motion-safe:animate-pulse")}/>{children}</span>;
}
export function Card({children,className}: {children:ReactNode;className?:string}) {return <section className={cn("panel min-w-0 p-4 sm:p-6",className)}>{children}</section>;}
export function CardHeader({title,description,action}: {title:string;description?:string;action?:ReactNode}) {return <header className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-bold">{title}</h2>{description&&<p className="mt-1 text-xs leading-6 text-muted-foreground">{description}</p>}</div>{action}</header>;}
