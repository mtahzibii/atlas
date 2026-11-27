"use client";
import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const generatedId = useId();
  const control = Children.toArray(children).find(child => isValidElement(child) && (child.type === Input || child.type === "input" || child.type === "textarea" || child.type === "select")) as ReactElement<{ id?: string }> | undefined;
  const id = control?.props.id ?? generatedId;
  return <div className="grid gap-2 text-sm"><label htmlFor={id}>{label}</label>{Children.map(children, child => isValidElement(child) && control && child.type === control.type ? cloneElement(child as ReactElement<{ id?: string }>, { id }) : child)}</div>;
}
export function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) { const id = useId(); return <div className="grid gap-2 text-sm"><label htmlFor={id}>{label}</label><select id={id} className="min-h-11 w-full rounded-xl border border-border bg-card px-3" value={value} onChange={e => onChange(e.target.value)}>{children}</select></div>; }
