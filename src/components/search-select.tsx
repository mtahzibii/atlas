"use client";
import * as Popover from "@radix-ui/react-popover";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { controlClass, fieldClass } from "@/components/ui/design";
import { cn } from "@/lib/utils";
import { searchScore } from "@/lib/fuzzy";
export function SearchMultiSelect({label, values, options, onChange}: {
  label:string; values:string[]; options:SelectOption[]; onChange:(values:string[])=>void;
}) {
  const selected = new Set(values);
  return <div className="min-w-0 space-y-2">
    <SearchSelect label={label} value="" options={options.filter(option=>!selected.has(option.value))}
      onChange={value=>onChange([...values,value])}/>
    <div className="flex flex-wrap gap-1">
      {values.map(value=>{
        const title=options.find(option=>option.value===value)?.label ?? value;
        return <button key={value} type="button" className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs"
          aria-label={"حذف "+title} onClick={()=>onChange(values.filter(v=>v!==value))}>
          <bdi className="truncate">{title}</bdi><X size={14} className="shrink-0"/>
        </button>;
      })}
    </div>
  </div>;
}

export function FormSearchSelect({name, initial, options, label}: {name:string; initial:string; options:SelectOption[]; label:string}) {
  const [value,setValue]=useState(initial);
  return <><input type="hidden" name={name} value={value}/><SearchSelect label={label} value={value} onChange={setValue} options={options}/></>;
}

export type SelectOption = { value: string; label: string; disabled?: boolean };
export function SearchSelect({ label, value, onChange, options, disabled, hideLabel = false, compactOptions = false, wideOptions = false, tolerance = 0 }: { wideOptions?:boolean; label: string; value: string; onChange: (value: string) => void; options: SelectOption[]; disabled?: boolean; hideLabel?: boolean; compactOptions?: boolean; tolerance?: number }) {
  const id = useId(), [open, setOpen] = useState(false), [query, setQuery] = useState(""), [cursor, setCursor] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = options.find(o => o.value === value);
  const visible = useMemo(() => !open ? [] : options.map(o => ({ ...o, score: searchScore(o.label, query, tolerance) })).filter(o => Number.isFinite(o.score)).sort((a, b) => a.score - b.score), [open, options, query, tolerance]);
  const preferred = visible.findIndex(o => !o.disabled && o.value === (cursor ?? (query ? null : value)));
  const active = preferred >= 0 ? preferred : visible.findIndex(o => !o.disabled);
  const optionId = active >= 0 ? id + "-option-" + active : undefined;
  useEffect(() => {
    if (optionId) document.getElementById(optionId)?.scrollIntoView({block:"nearest"});
  }, [optionId, query]);

  function toggle(next:boolean) {
    setOpen(next);
    setQuery("");
    setCursor(null);
  }
  function choose(v:string) {
    onChange(v);
    toggle(false);
  }

  return <div className={fieldClass}>
    <label htmlFor={id} className={hideLabel ? "sr-only" : undefined} id={id+"-label"}>{label}</label>
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild>
        <button id={id} ref={trigger} type="button" role="combobox" aria-labelledby={id+"-label"}
          aria-expanded={open} disabled={disabled} className={cn(controlClass,"flex items-center justify-between gap-2 text-right")}
          onKeyDown={e=>{
            if (e.key==="ArrowDown" || e.key==="ArrowUp") {
              e.preventDefault();
              toggle(true);
              if (e.key==="ArrowUp" && !selected) setCursor(options.findLast(o=>!o.disabled)?.value ?? null);
            }
          }}>
          <span dir="auto" className="truncate">{selected?.label ?? "انتخاب کنید"}</span>
          <ChevronDown size={17} className="shrink-0" aria-hidden/>
        </button>
      </Popover.Trigger>
      <Popover.Portal container={trigger.current?.closest("dialog") ?? undefined}>
        <Popover.Content dir="rtl" aria-label={label} sideOffset={6} collisionPadding={8} align="start"
          className={cn("z-[100] min-w-52 max-w-[calc(100vw-1rem)] rounded-xl border border-border bg-card p-2 text-foreground shadow-lg",wideOptions?"w-[max(44rem,var(--radix-popover-trigger-width))]":"w-[var(--radix-popover-trigger-width)]")}>
          <input maxLength={100} autoFocus aria-label={"جستجو در "+label} role="searchbox" value={query}
            onChange={e=>{setQuery(e.target.value); setCursor(null);}}
            aria-controls={id+"-list"} aria-activedescendant={optionId}
            className="mb-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-base sm:text-sm"
            placeholder="جستجو…" onKeyDown={e=>{
              if (e.nativeEvent.isComposing) return;
              if (e.key==="Enter") {
                e.preventDefault();
                if (active >= 0) choose(visible[active].value);
                return;
              }
              const edge = !query && (e.key==="Home" || e.key==="End");
              if (!edge && e.key!=="ArrowDown" && e.key!=="ArrowUp") return;
              e.preventDefault();
              const step = e.key==="ArrowDown" || e.key==="Home" ? 1 : -1;
              let next = edge ? (step===1 ? 0 : visible.length-1) : active+step;
              while (visible[next]?.disabled) next+=step;
              if (visible[next]) setCursor(visible[next].value);
            }}/>
          <div id={id+"-list"} role="listbox" aria-labelledby={id+"-label"}
            className="max-h-[min(16rem,calc(var(--radix-popover-content-available-height)-5rem))] overflow-y-auto overscroll-contain">
            {visible.map((o,i)=><button key={o.value} id={id+"-option-"+i} data-value={o.value}
              type="button" role="option" tabIndex={-1} aria-selected={value===o.value} disabled={o.disabled}
              onMouseMove={()=>{if (!o.disabled && active!==i) setCursor(o.value);}} onClick={()=>choose(o.value)}
              className={cn("flex w-full items-center justify-between gap-2 rounded-lg px-3 text-right text-sm disabled:opacity-50",
                compactOptions ? "min-h-8 py-1" : "min-h-11", active===i && "bg-primary/10 text-primary")}>
              <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">{o.label}</span>
              {value===o.value && <Check size={16} aria-hidden className="shrink-0 text-success"/>}
            </button>)}
          </div>
          {!visible.length && <p role="status" className="p-3 text-xs leading-7">موردی یافت نشد.</p>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
