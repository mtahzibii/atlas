"use client";
import { useId, useRef } from "react";
import { Upload, X, FileText } from "lucide-react";
import { Button } from "./ui/button";
import { persianDigits } from "@/lib/date";

export function FileUpload({ label, files, onChange, description }: { label: string; files: File[]; onChange: (files: File[]) => void; description?: string }) {
  const id = useId(), input = useRef<HTMLInputElement>(null);
  return <div className="space-y-3">
    <label htmlFor={id} className="block text-sm font-medium">{label}</label>
    <div className="space-y-4 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><Upload className="shrink-0 text-primary" size={25}/><p className="text-sm">{files.length ? `${persianDigits(files.length)} فایل انتخاب شده است` : "فایلی انتخاب نشده است"}</p></div><Button type="button" variant="outline" aria-label={`انتخاب فایل برای ${label}`} onClick={() => input.current?.click()}><Upload size={17}/>انتخاب فایل</Button></div>
      <input ref={input} id={id} className="block w-full rounded-lg border border-border bg-card p-2 text-sm file:me-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1" type="file" multiple aria-describedby={description ? `${id}-help` : undefined} onChange={e => { onChange(Array.from(e.target.files ?? [])); e.target.value = ""; }}/>
      {description && <p id={`${id}-help`} className="text-xs leading-7 text-muted-foreground">{description}</p>}
      {files.length > 0 && <ul className="space-y-2">{files.map((file, index) => <li key={`${index}-${file.name}`} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-sm"><FileText size={18} className="shrink-0 text-primary"/><span className="min-w-0 flex-1 break-all">{file.name}<small className="mr-2 text-muted-foreground">{persianDigits(Math.ceil(file.size / 1024))} کیلوبایت</small></span><Button type="button" variant="ghost" aria-label={`حذف فایل ${file.name}`} onClick={() => onChange(files.filter((_, i) => i !== index))}><X size={17}/></Button></li>)}</ul>}
    </div>
  </div>;
}
