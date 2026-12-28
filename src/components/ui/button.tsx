import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils";
const exportStyle = "border border-blue-200 bg-blue-50 text-blue-800 hover:border-blue-300 hover:bg-blue-100";
const variants = cva("inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-3.5 text-[13px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none disabled:opacity-50 disabled:pointer-events-none", { variants: { variant: { default: "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90", outline: "border border-border bg-card text-foreground hover:border-primary/30 hover:bg-muted/60", view: "min-w-32 border border-slate-300 bg-card text-foreground hover:border-slate-400 hover:bg-muted/50", ghost: "text-muted-foreground hover:bg-muted hover:text-foreground", reset: "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100", export: exportStyle, pdf: exportStyle } }, defaultVariants: { variant: "default" } });
export function Button({ className, variant, compact = variant === "export" || variant === "pdf", asChild, title, ...props }: ComponentPropsWithRef<"button"> & VariantProps<typeof variants> & { asChild?: boolean; compact?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component data-variant={variant} data-ui-button="true" data-compact={compact || undefined} className={cn(variants({ variant }), compact && "h-[29px] gap-1.5 px-2.5 [&_svg]:size-3.5", className)} title={title ?? props["aria-label"] ?? (typeof props.children === "string" ? props.children : undefined)} {...props} />;
}
