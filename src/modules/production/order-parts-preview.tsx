"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChevronDown } from "lucide-react";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import type { BomSnapshotRow } from "@/modules/catalog/schemas";

export type PartsList = { id: string; productModelId: string; version: number; rows: BomSnapshotRow[] };
export function PartsTable({ rows, quantity }: { rows: BomSnapshotRow[]; quantity: number }) {
  return <><div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead><tr className="border-b border-border text-muted-foreground">{["قطعه", "مدل / پارت‌نامبر", "تعداد در هر دستگاه", "تعداد کل", "توضیحات"].map(label => <th key={label} className="p-3 font-medium">{label}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index} className="border-b border-border last:border-0"><td className="p-3">{row.categoryName}</td><td className="p-3"><p>{row.partName || "انتخاب هنگام تولید"}</p><p dir="ltr" className="mt-1 text-right text-xs text-muted-foreground">{row.partNumber || "—"}</p></td><td className="p-3">{persianDigits(row.quantity)}</td><td className="p-3">{persianDigits(row.quantity * (Number.isInteger(quantity) && quantity > 0 ? quantity : 0))}</td><td className="p-3"><span>{row.variable ? "متغیر" : "ثابت"}{row.optional ? " / اختیاری" : ""}</span>{row.notes && <p className="mt-1 text-xs leading-6 text-muted-foreground">{row.notes}</p>}{row.alternatives?.length > 0 && <p className="mt-1 text-xs leading-6 text-muted-foreground">جایگزین مجاز: {row.alternatives.map(p => p.partNumber).join("، ")}</p>}</td></tr>)}</tbody></table></div><p className="mt-3 text-xs leading-7 text-muted-foreground">تعداد کل بر اساس تعداد دستگاه‌های این سفارش است؛ اقلام اختیاری و متغیر مطابق لیست مشخص شده‌اند.</p></>;
}
export function OrderPartsPreview({ bomId, productId, quantity }: { bomId: string; productId: string; quantity: number }) {
  const [data, setData] = useState<PartsList | null>(null), [error, setError] = useState(""), [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setData(null); setError("");
    void requestJson(`/api/production/boms/${bomId}`).then((value: PartsList) => {
      if (current) { if (value.id !== bomId || value.productModelId !== productId) setError("لیست قطعات متعلق به مدل انتخاب‌شده نیست."); else setData(value); }
    }).catch(e => { if (current) setError((e as Error).message); });
    return () => { current = false; };
  }, [bomId, productId, retry]);
  // Hide the previous snapshot immediately when model/version changes, before the effect runs.
  const selected = data?.id === bomId && data.productModelId === productId ? data : null;
  return <section className="min-w-0 rounded-xl border border-border bg-background/50 p-4" aria-label="لیست قطعات مدل انتخاب‌شده">
    <details key={bomId} open className="group"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden"><span>لیست قطعات {selected ? `— LOM نسخه ${persianDigits(selected.version)}` : "مدل انتخاب‌شده"}</span><ChevronDown size={20} className="shrink-0 transition-transform group-open:rotate-180"/></summary><div className="pt-3">
    {error ? <p role="alert" className="text-sm text-danger">{error}<Button type="button" variant="outline" className="mr-3" onClick={() => setRetry(n => n + 1)}>تلاش دوباره</Button></p> : !selected ? <p role="status" className="text-sm text-muted-foreground">در حال دریافت لیست قطعات…</p> : <>
      <PartsTable rows={selected.rows} quantity={quantity}/>
    </>}
    </div></details></section>;
}
