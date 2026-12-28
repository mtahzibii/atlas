"use client";
import { Children, Fragment, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { SearchSelect } from "@/components/search-select";
import { fieldClass } from "@/components/ui/design";
import { Input } from "@/components/ui/input";
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const generatedId = useId();
  const control = Children.toArray(children).find(child => isValidElement(child) && (child.type === Input || child.type === "input" || child.type === "textarea" || child.type === "select")) as ReactElement<{ id?: string }> | undefined;
  const id = control?.props.id ?? generatedId;
  return <div className={fieldClass}><label htmlFor={id}>{label}</label>{Children.map(children, child => isValidElement(child) && control && child.type === control.type ? cloneElement(child as ReactElement<{ id?: string }>, { id }) : child)}</div>;
}
export function Select({ label, value, onChange, children, disabled, hideLabel }: {
  searchable?: boolean; disabled?:boolean; hideLabel?:boolean; label:string; value:string;
  onChange:(value:string)=>void; children:ReactNode;
}) {
  function collect(nodes:ReactNode, disabledGroup=false): {value:string;label:string;disabled?:boolean}[] {
    return Children.toArray(nodes).filter(isValidElement).flatMap(child=>{
    const props = (child as ReactElement<{value?:string;children:ReactNode;disabled?:boolean}>).props;
    if(child.type==="optgroup" || child.type===Fragment) return collect(props.children,disabledGroup || props.disabled);
    const text = Children.toArray(props.children).join("");
    return [{value:String(props.value ?? text),label:text,disabled:disabledGroup || props.disabled}];
    });
  }
  const options = collect(children);
  return <SearchSelect disabled={disabled} hideLabel={hideLabel} tolerance={label.includes("مشتری")?3:0}
    label={label} value={value} onChange={onChange} options={options}/>;
}
