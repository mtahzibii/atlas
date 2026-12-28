"use client";

import { useId, useRef, type ReactNode } from "react";
import { CloudUpload, Paperclip, X, FileText } from "lucide-react";
import { Button } from "./ui/button";
import { persianDigits } from "@/lib/date";

type PickerProps = {
  label: string;
  description?: string;
  accept?: string;
  multiple?: boolean;
  hideLabel?: boolean;
  hasFile?: boolean;
  submitAction?: ReactNode;
  disabled?: boolean;
  onPick: (files: File[]) => void;
};

export function FilePicker({label, description, accept, multiple, hideLabel, hasFile, onPick, submitAction, disabled}: PickerProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const action = hasFile ? (multiple ? "افزودن فایل دیگر" : "جایگزینی فایل") : "انتخاب فایل";
  const help = description ? id + "-help" : undefined;

  return <div className={hideLabel ? "flex" : "flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2 transition-colors focus-within:border-primary hover:border-primary/50"}>
    <div className={hideLabel ? "sr-only" : "flex min-w-0 flex-[1_1_12rem] items-center gap-2.5"}>
      <CloudUpload aria-hidden size={20} className="shrink-0 text-primary"/>
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-sm font-medium [overflow-wrap:anywhere]">{label}</label>
        {description && <p id={help} className="mt-0.5 text-xs leading-5 text-muted-foreground">{description}</p>}
      </div>
    </div>
    <input ref={input} id={id} hidden type="file" accept={accept} multiple={multiple} disabled={disabled}
      aria-describedby={help} onChange={event => {
        const picked = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (picked.length) onPick(picked);
      }}/>
    <div className="flex min-w-0 flex-wrap items-center gap-2 [&>button]:max-w-full [&>button]:px-2.5 [&>button]:text-xs">
      <Button type="button" disabled={disabled} variant="outline" aria-label={action + " برای " + label}
        aria-describedby={help} onClick={() => input.current?.click()} className="text-primary">
        <Paperclip aria-hidden size={15}/>{action}
      </Button>
      {submitAction}
    </div>
  </div>;
}

type UploadProps = Omit<PickerProps, "onPick" | "hasFile"> & {
  inline?: boolean;
  files: File[];
  onChange: (files: File[]) => void;
};

export function FileUpload({inline=false, files, onChange, multiple = true, ...picker}: UploadProps) {
  function addFiles(picked: File[]) {
    if (!multiple) return onChange(picked.slice(0, 1));
    const next = [...files];
    for (const file of picked) {
      const duplicate = next.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified);
      if (!duplicate) next.push(file);
    }
    onChange(next);
  }

  return <div className={inline?"flex min-w-0 items-center gap-2 [&>div]:shrink-0":"min-w-0 space-y-1.5"}>
    <FilePicker {...picker} multiple={multiple} hasFile={files.length > 0} onPick={addFiles}/>
    {files.length > 0 && <ul aria-live="polite" className={inline?"flex min-w-0 items-center gap-2 overflow-x-auto overscroll-x-contain [&>li]:shrink-0":"flex min-w-0 flex-wrap gap-1.5"}>
      {files.map((file, index) => <li key={index} className="flex min-w-0 max-w-full items-center gap-1.5 rounded-lg bg-muted ps-2 text-xs">
        <FileText size={14} aria-hidden className="shrink-0 text-primary"/>
        <bdi className="min-w-0 max-w-48 truncate" title={file.name}>{file.name}</bdi>
        {!inline && <span className="shrink-0 text-muted-foreground">{persianDigits(Math.ceil(file.size / 1024))} کیلوبایت</span>}
        <Button type="button" variant="ghost" disabled={picker.disabled} compact className="size-8 p-0 hover:text-danger"
          aria-label={"حذف فایل " + file.name} onClick={() => onChange(files.filter((_, i) => i !== index))}>
          <X aria-hidden/>
        </Button>
      </li>)}
    </ul>}
  </div>;
}
