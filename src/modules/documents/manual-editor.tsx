"use client";
import { useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestJson } from "@/modules/auth/client";

type Props = { id: string; revision: number; title: string; filename: string; body: string; currentUrl: string; children: ReactNode };
export function ManualEditor({ id, revision, title, filename, body, currentUrl, children }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!editing) return <><header className="flex items-center justify-between gap-3"><div className="min-w-0"><h1 className="text-xl font-bold">{title}</h1><p className="mt-1 break-all text-xs text-muted-foreground"><bdi>{filename}</bdi></p></div><Button variant="outline" aria-label="ویرایش راهنما" title="ویرایش راهنما" onClick={() => setEditing(true)}><Pencil size={16}/></Button></header>{children}</>;
  return <form className="panel space-y-4 p-5" onSubmit={async event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      await requestJson(`/api/documents/manuals/${id}`, "POST", { ...Object.fromEntries(values), revision });
      if (new URLSearchParams(window.location.search).has("revision")) router.replace(currentUrl);
      else router.refresh();
      setEditing(false);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }}><h1 className="text-lg font-bold">ویرایش راهنمای فنی</h1>
    <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">عنوان راهنما<Input name="title" defaultValue={title} required maxLength={200}/></label>
    <label className="space-y-1 text-sm">نام فایل Markdown<Input name="filename" dir="auto" defaultValue={filename} required maxLength={150} pattern=".+\.[mM][dD]"/></label></div>
    <label className="block space-y-1 text-sm">متن راهنما (Markdown)<textarea className="block min-h-96 w-full rounded-lg border border-border bg-card p-3 text-sm leading-7" name="body" dir="auto" defaultValue={body} required maxLength={400000}/></label>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <div className="flex gap-2"><Button disabled={busy} type="submit">{busy ? "در حال ذخیره…" : "ذخیره تغییرات"}</Button><Button disabled={busy} type="button" variant="outline" onClick={() => { setEditing(false); setError(""); }}>انصراف</Button></div>
  </form>;
}
