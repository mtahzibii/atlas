"use client";
import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { SearchSelect } from "@/components/search-select";
import { controlClass, fieldClass } from "@/components/ui/design";
import { Input } from "@/components/ui/input";
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const generatedId = useId();
  const control = Children.toArray(children).find(child => isValidElement(child) && (child.type === Input || child.type === "input" || child.type === "textarea" || child.type === "select")) as ReactElement<{ id?: string }> | undefined;
  const id = control?.props.id ?? generatedId;
  return <div className={fieldClass}><label htmlFor={id}>{label}</label>{Children.map(children, child => isValidElement(child) && control && child.type === control.type ? cloneElement(child as ReactElement<{ id?: string }>, { id }) : child)}</div>;
}
export function Select({ label, value, onChange, children, searchable = false, disabled = false }: { searchable?: boolean; disabled?:boolean; label: string; value: string; onChange: (value: string) => void; children: ReactNode }) { const id = useId(); if(searchable || label.startsWith("فیلتر") || label==="مشتری جدید") return <SearchSelect disabled={disabled} tolerance={label.includes("مشتری")?3:0} label={label} value={value} onChange={onChange} options={Children.toArray(children).filter(isValidElement).map(c=>{const p=(c as ReactElement<{value?:string;children:ReactNode}>).props;return {value:String(p.value ?? p.children ?? ""),label:Children.toArray(p.children).join("")};})}/>; return <div className={fieldClass}><label htmlFor={id}>{label}</label><select disabled={disabled} id={id} className={controlClass} value={value} onChange={e => onChange(e.target.value)}>{children}</select></div>; }
