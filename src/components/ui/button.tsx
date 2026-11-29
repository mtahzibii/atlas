import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
const variants = cva("inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-3.5 text-[13px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none disabled:opacity-50 disabled:pointer-events-none", { variants: { variant: { default: "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90", outline: "border border-border bg-card text-foreground hover:border-primary/30 hover:bg-muted/60", ghost: "text-muted-foreground hover:bg-muted hover:text-foreground", reset: "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100", export: "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100", pdf: "border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100" } }, defaultVariants: { variant: "default" } });
export function Button({ className, variant, asChild, title, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof variants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component data-ui-button="true" className={cn(variants({ variant }), className)} title={title ?? props["aria-label"] ?? (typeof props.children === "string" ? props.children : undefined)} {...props} />;
}
