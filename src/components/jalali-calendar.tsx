"use client";
import { useState } from "react";
import { addMonths, format, getDay, getDaysInMonth, setDate, startOfMonth } from "date-fns-jalali";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { jalaliInput, persianDigits } from "@/lib/date";
// NFR-01: interactive calendar demo; never persists production data.
export function JalaliCalendar() {
  const [month, setMonth] = useState(() => startOfMonth(new Date(2026, 10, 26)));
  const [value, setValue] = useState("");
  const [selected, setSelected] = useState("");
  const result = value ? jalaliInput.safeParse(value) : null;
  const offset = (getDay(month) + 1) % 7;
  function choose(day: number) { const next = format(setDate(month, day), "yyyy/MM/dd"); setSelected(next); setValue(persianDigits(next)); }
  return <section className="panel p-5"><h2 className="mb-3 flex items-center gap-2 font-bold"><CalendarDays size={19}/>تقویم جلالی</h2><p className="mb-4 text-xs leading-6 text-muted-foreground">آزمایش ورودی تاریخ؛ بدون ذخیره اطلاعات</p><div className="mb-3 flex items-center justify-between"><Button variant="ghost" aria-label="ماه قبل" onClick={()=>setMonth(addMonths(month,-1))}><ChevronRight size={18}/></Button><span className="text-sm">{persianDigits(format(month,"yyyy/MM"))}</span><Button variant="ghost" aria-label="ماه بعد" onClick={()=>setMonth(addMonths(month,1))}><ChevronLeft size={18}/></Button></div><div className="grid grid-cols-7 text-center">{["ش","ی","د","س","چ","پ","ج"].map((d,i)=><span key={i} className="py-2 text-xs text-muted-foreground">{d}</span>)}{Array.from({length:offset},(_,i)=><span key={`empty-${i}`}/>)}{Array.from({length:getDaysInMonth(month)},(_,i)=>{const date=format(setDate(month,i+1),"yyyy/MM/dd");return <button type="button" key={i} aria-label={persianDigits(date)} aria-pressed={date===selected} onClick={()=>choose(i+1)} className={`min-h-11 min-w-11 rounded-lg text-sm ${date===selected?"bg-primary text-white":"hover:bg-muted"}`}>{persianDigits(i+1)}</button>;})}</div><label htmlFor="jalali-date" className="mb-2 mt-4 block text-sm">تاریخ نمونه</label><Input id="jalali-date" dir="ltr" value={value} placeholder="۱۴۰۵/۰۹/۰۵" aria-describedby="date-feedback" aria-invalid={result?.success===false} onChange={e=>{setValue(e.target.value);setSelected("");}}/><p id="date-feedback" aria-live="polite" className={`mt-3 text-xs leading-6 ${result?.success===false?"text-danger":"text-muted-foreground"}`}>{!result?"یک روز انتخاب کنید یا تاریخ را بنویسید.":result.success?`UTC: ${result.data.toISOString()}`:"تاریخ معتبر با قالب ۱۴۰۵/۰۹/۰۵ وارد کنید."}</p></section>;
}
