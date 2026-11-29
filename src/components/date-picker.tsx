"use client";
import { useId, useRef, useState } from "react";
import { addMonths, format, getDay, getDaysInMonth, parse, setDate, startOfMonth } from "date-fns-jalali";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { jalaliInput, latinDigits, persianDigits } from "@/lib/date";

const months = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
function today() {
  const parts = new Intl.DateTimeFormat("en-US-u-ca-persian", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return ["year", "month", "day"].map(type => parts.find(p => p.type === type)!.value).join("/");
}
export function DatePicker({ label, value, onChange, required = false, compact = false }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; compact?: boolean }) {
  const id = useId(), dialog = useRef<HTMLDialogElement>(null);
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const valid = !value || jalaliInput.safeParse(value).success;
  function open() { const date = valid && value ? latinDigits(value) : today(); setMonth(startOfMonth(parse(date, "yyyy/MM/dd", new Date()))); dialog.current?.showModal(); }
  function choose(date: string) { onChange(date); dialog.current?.close(); }
  const year = Number(format(month, "yyyy")), monthIndex = Number(format(month, "MM")) - 1;
  const offset = (getDay(month) + 1) % 7;
  return <div className="min-w-0 flex flex-col gap-2">
    <label htmlFor={id} className="block text-sm font-medium">{label}</label>
    <div className="relative"><Input id={id} required={required} dir="ltr" value={persianDigits(value)} placeholder="انتخاب تاریخ" aria-invalid={!valid} aria-describedby={!valid ? `${id}-error` : undefined} onClick={open} onKeyDown={e => { if (e.key === "ArrowDown") { e.preventDefault(); open(); } }} onChange={e => onChange(e.target.value)} className={compact ? "h-9 min-h-9 pl-10" : "pl-12"}/><button type="button" title={`انتخاب ${label}`} aria-label={`انتخاب ${label}`} aria-haspopup="dialog" aria-controls={`${id}-calendar`} className={`absolute inset-y-0 left-0 flex ${compact ? "w-10" : "w-12"} items-center justify-center rounded-l-xl text-primary hover:bg-muted`} onClick={open}><CalendarDays size={20}/></button></div>
    {!valid && <p id={`${id}-error`} className="text-xs text-danger">تاریخ معتبر را از تقویم انتخاب کنید.</p>}
    <dialog ref={dialog} id={`${id}-calendar`} aria-labelledby={`${id}-title`} onClick={e => { if (e.target === dialog.current) dialog.current.close(); }} className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl backdrop:bg-slate-950/40">
      <div className="mb-5 flex items-center justify-between"><h2 id={`${id}-title`} className="flex items-center gap-2 font-bold"><CalendarDays size={19}/>انتخاب {label}</h2><Button type="button" variant="ghost" aria-label="بستن تقویم" onClick={() => dialog.current?.close()}><X size={18}/></Button></div>
      <div className="mb-4 flex items-center gap-2"><Button type="button" variant="ghost" aria-label="ماه قبل" onClick={() => setMonth(addMonths(month, -1))}><ChevronRight size={18}/></Button><select aria-label="ماه" value={monthIndex} onChange={e => setMonth(addMonths(month, Number(e.target.value) - monthIndex))} className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-card px-2 text-sm">{months.map((name, i) => <option key={name} value={i}>{name}</option>)}</select><select aria-label="سال" value={year} onChange={e => setMonth(addMonths(month, (Number(e.target.value) - year) * 12))} className="min-h-11 rounded-xl border border-border bg-card px-2 text-sm">{Array.from({ length: 201 }, (_, i) => year - 100 + i).map(y => <option key={y} value={y}>{persianDigits(y)}</option>)}</select><Button type="button" variant="ghost" aria-label="ماه بعد" onClick={() => setMonth(addMonths(month, 1))}><ChevronLeft size={18}/></Button></div>
      <div className="grid grid-cols-7 gap-1 text-center">{["ش", "ی", "د", "س", "چ", "پ", "ج"].map((d, i) => <span key={i} className="py-2 text-xs text-muted-foreground">{d}</span>)}{Array.from({ length: offset }, (_, i) => <span key={`empty-${i}`}/>)}{Array.from({ length: getDaysInMonth(month) }, (_, i) => { const date = format(setDate(month, i + 1), "yyyy/MM/dd"), selected = date === latinDigits(value); return <button type="button" key={date} aria-label={persianDigits(date)} aria-pressed={selected} onClick={() => choose(date)} className={`min-h-11 rounded-xl text-sm transition-colors ${selected ? "bg-primary font-bold text-white" : date === today() ? "bg-primary/10 font-bold text-primary hover:bg-primary/20" : "hover:bg-muted"}`}>{persianDigits(i + 1)}</button>; })}</div>
      <div className="mt-5 flex justify-between gap-2 border-t border-border pt-4"><Button type="button" variant="outline" onClick={() => choose(today())}>امروز</Button>{!required && <Button type="button" variant="ghost" onClick={() => choose("")}>پاک کردن تاریخ</Button>}</div>
    </dialog>
  </div>;
}
