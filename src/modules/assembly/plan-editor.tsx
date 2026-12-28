"use client";

import { exactLomModel } from "./model-display";
import { technicalSpec } from "@/modules/catalog/technical-spec";
import { useId, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchSelect } from "@/components/search-select";
import { Input } from "@/components/ui/input";
import { Field } from "@/modules/tested-parts/controls";
import { persianDigits } from "@/lib/date";
import type { AssemblyData } from "./types";
import { extraRowKey } from "./policy";

import {nodeLabels,type PartNode} from "./nodes";
import {splitNodePlan} from "./node-plan";

const manualModel = "manual";

export function PlanEditor({ data, busy, save, cancel, node, selectedModels }: {
  node?:PartNode;
  selectedModels?:Map<string,string>;
  data: AssemblyData;
  busy: boolean;
  save: (body: {expectedRevision:number;rows:{key:string;quantity:number;}[];reason:string;approve:boolean},origins:Map<string,string[]>,changed:Set<string>) => Promise<void>;
  cancel: () => void;
}) {
  const [plan]=useState(()=>node?splitNodePlan(data.plan.rows,new Set(data.components.filter(c=>!c.removedAt).map(c=>c.rowKey))):
    {rows:data.plan.rows,origins:new Map<string,string[]>(),locked:new Set<string>()});
  const [rows, setRows] = useState(()=>plan.rows.map(row => {
    const sources=plan.origins.get(row.key);
    const selected=new Set<string>();
    for(let i=0;i<row.quantity;i++){
      const id=selectedModels?.get(sources?.[i] ?? row.key+":"+i)
        ?? data.components.find(c=>!c.removedAt && c.rowKey===row.key && c.slot===i)?.partModelId;
      if(id) selected.add(id);
    }
    const model = selected.size===1 ? [...selected][0] : row.partModelId ?? (!selected.size ? exactLomModel(row,data.models)?.id ?? null : null);
    return {
    mixedModels:selected.size>1 ? [...selected] : [],
    modelChanged:false,
    node:row.node,
    key: row.key, categoryId: row.categoryId, partModelId: model, quantity: row.quantity,
    variable: row.variable, optional: row.optional, alternativeIds: row.alternativeIds.filter(id=>id!==model), notes: row.notes,
    manualPartNumber: row.manualPartNumber as string | undefined,
  };}));
  const visible=rows.filter(row=>!node||row.node===node);
  const [reason, setReason] = useState("");
  const [approve, setApprove] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<{ key: string; label: string } | null>(null);
  const removalDialog = useRef<HTMLDialogElement>(null);
  const removalTitle = useId();
  const categories = data.categories.filter(category => !/^caddy$/i.test(category.name.trim()));
  const change = (key: string, value: Partial<typeof rows[number]>) =>
    setRows(current => current.map(row => row.key === key ? { ...row, ...value, modelChanged:row.modelChanged || "partModelId" in value || "variable" in value } : row));
  const incomplete = rows.some(row => !row.categoryId || !row.variable && !row.partModelId || row.manualPartNumber?.trim() === "");

  return <form className="panel p-4 sm:p-5" onSubmit={async event => {
    event.preventDefault();
    if (busy || incomplete || reason.trim().length < 3) return;
    try {
      const changed=new Set(rows.filter(row=>row.modelChanged).map(row=>row.key));
      const payload=rows.map(({modelChanged,mixedModels,...row})=>row);
      await save({ expectedRevision: data.unit.revision, rows:payload, reason, approve },plan.origins,changed);
      cancel();
    } catch {}
  }}>
    <fieldset disabled={busy} className="m-0 min-w-0 space-y-4 border-0 p-0">
      <h3 className="text-lg font-bold">{node?<>ویرایش قطعات <bdi className="text-primary">{nodeLabels[node]}</bdi></>:"تغییر لیست قطعات این دستگاه"}</h3>
      {node&&<p className="text-sm text-muted-foreground">تعداد و مدل قطعات فقط برای <bdi>{nodeLabels[node]}</bdi> تغییر می‌کند.</p>}
      {!!plan.locked.size&&<p className="text-sm text-warning">ردیف‌های چندنودی دارای قطعه نصب‌شده برای حفظ سریال‌ها از ویرایش خارج شده‌اند.</p>}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[37rem] table-fixed text-start text-sm [&_td]:align-top [&_button[role=combobox]]:min-h-8">
          <colgroup><col className="w-1/4"/><col/><col className="w-24"/><col className="w-24"/><col className="w-14"/></colgroup>
          <thead><tr className="border-b border-border bg-muted/40">
            {["دسته قطعه", "مدل قطعه", "تعداد", "مدل متغیر", "حذف"].map(label =>
              <th key={label} scope="col" className="px-3 py-2 text-start">{label}</th>
            )}
          </tr></thead>
          <tbody>{visible.map((row, index) => {
            const models = data.models.filter(model => model.categoryId === row.categoryId);
            const manual = row.manualPartNumber !== undefined;
            return <tr key={row.key} className="border-b border-border last:border-b-0">
              <td className="p-2">
                <SearchSelect label={`دسته قطعه ${index + 1}`} hideLabel compactOptions disabled={busy} value={row.categoryId}
                  options={[{ value: "", label: "انتخاب دسته" }, ...categories.map(category => ({ value: category.id, label: category.name }))]}
                  onChange={categoryId => categoryId!==row.categoryId && change(row.key, { categoryId, notes:"", partModelId: null, manualPartNumber: undefined, alternativeIds: [] })}/>
              </td>
              <td className="p-2">
                <SearchSelect label={`مدل قطعه ${index + 1}`} hideLabel compactOptions
                  disabled={busy || !row.categoryId} value={manual ? manualModel : row.partModelId ?? ""}
                  options={[
                    { value: "", disabled:!!row.partModelId || manual, label: !row.modelChanged && row.mixedModels.length ? "مدل‌های انتخاب‌شده برای هر جایگاه" : technicalSpec(row) || "انتخاب مدل" },
                    ...(row.variable ? [{ value: manualModel, label: "وارد کردن مدل دستی" }] : []),
                    ...(!manual && row.partModelId && !models.some(m=>m.id===row.partModelId) ? [{value:row.partModelId,label:plan.rows.find(r=>r.key===row.key)?.partNumber || "مدل قبلی",disabled:true}] : []),
                    ...models.map(model => ({ value: model.id, label: model.partNumber + " — " + model.name })),
                  ]}
                  onChange={value => change(row.key, { partModelId: value === manualModel ? null : value || null,
                      manualPartNumber: value === manualModel ? "" : undefined,
                      alternativeIds: row.alternativeIds.filter(id => id !== value) })}/>
                {!row.modelChanged && row.mixedModels.length>0 && <p className="mt-1 text-xs text-muted-foreground">
                  {row.mixedModels.map(id=>models.find(m=>m.id===id)?.partNumber ?? "—").join("، ")}
                </p>}
                {manual && <Input dir="ltr" className="mt-1.5 min-h-8" required maxLength={300} aria-label={`پارت نامبر دستی قطعه ${index + 1}`}
                  placeholder="Part number" value={row.manualPartNumber} onChange={event => change(row.key, { manualPartNumber: event.target.value })}/>}
              </td>
              <td className="w-24 p-2"><Input type="number" className="min-h-8" aria-label={`تعداد قطعه ${index + 1}`} required min={row.optional ? 0 : 1}
                max={10000} value={row.quantity} onChange={event => change(row.key, { quantity: Number(event.target.value) })}/></td>
              <td className="p-2"><label className="flex h-8 items-center justify-center">
                <input className="size-4" type="checkbox" aria-label={`مدل متغیر قطعه ${index + 1}`} checked={row.variable}
                  onChange={event => change(row.key, { variable: event.target.checked, manualPartNumber: undefined })}/>
              </label></td>
              <td className="p-2"><div className="flex h-8 items-center justify-center"><Button type="button" variant="ghost" className="size-8 p-0 text-danger"
                aria-label={`حذف قطعه ${persianDigits(index + 1)}`} onClick={() => {
                  setPendingRemoval({ key: row.key, label: row.manualPartNumber?.trim() || models.find(model => model.id === row.partModelId)?.partNumber || categories.find(category => category.id === row.categoryId)?.name || `قطعه ${persianDigits(index + 1)}` });
                  removalDialog.current?.showModal();
                }}>
                <Trash2 size={16} aria-hidden/>
              </Button></div></td>
            </tr>;
          })}</tbody>
        </table>
        {!visible.length && <p className="p-4 text-sm text-muted-foreground">لیست قطعات خالی است.</p>}
      </div>
      <Button type="button" variant="outline" disabled={rows.length >= 300}
        onClick={() => setRows(current => [...current, {
          node, mixedModels:[], modelChanged:false, key: extraRowKey(), categoryId: "", partModelId: null, quantity: 1, variable: false,
          optional: false, alternativeIds: [], notes: "", manualPartNumber: undefined,
        }])}><Plus size={16} aria-hidden/>افزودن قطعه {node&&<bdi>{nodeLabels[node]}</bdi>}</Button>
      <div className="rounded-lg border border-border px-3 py-2">
        <Field label="دلیل تغییر لیست قطعات">
          <textarea rows={2} required minLength={3} maxLength={3000} value={reason} onChange={event => setReason(event.target.value)}
            className="w-full rounded-lg border border-border bg-card p-2"/>
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {data.canDirect && (data.unit.partsLockedAt || ["WAREHOUSE","DELIVERED"].includes(data.unit.status) || !rows.length) && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={approve}
          onChange={event => setApprove(event.target.checked)}/>تأیید به عنوان مدیر تولید</label>}
        <div className="ms-auto flex gap-2">
          <Button type="submit" disabled={incomplete || reason.trim().length < 3}>{approve ? "تأیید و اعمال تغییر" : !rows.length || data.unit.partsLockedAt || ["WAREHOUSE","DELIVERED"].includes(data.unit.status) ? "ارسال درخواست تأیید مدیر" : "مرحله بعد"}</Button>
          <Button type="button" variant="outline" onClick={cancel}>انصراف</Button>
        </div>
      </div>
    </fieldset>
    <dialog ref={removalDialog} aria-labelledby={removalTitle} onClose={() => setPendingRemoval(null)}
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-slate-950/50">
      <h4 id={removalTitle} className="font-bold">آیا از حذف این قطعه اطمینان دارید؟</h4>
      <p className="mt-2 break-all text-sm text-muted-foreground"><bdi>{pendingRemoval?.label}</bdi></p>
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="outline" autoFocus onClick={() => removalDialog.current?.close()}>انصراف</Button>
        <Button type="button" className="bg-danger text-white hover:bg-danger/90" onClick={() => {
          if (pendingRemoval) setRows(current => current.filter(item => item.key !== pendingRemoval.key));
          removalDialog.current?.close();
        }}>حذف قطعه</Button>
      </div>
    </dialog>
  </form>;
}
