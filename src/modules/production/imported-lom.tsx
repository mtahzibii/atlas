import {PaginatedTable} from "@/components/ui/pagination";
import type { BomSnapshotRow } from "../catalog/schemas";
import {nodeLabels,partNumberText,type Locations} from "../assembly/nodes";
import {persianDigits} from "@/lib/date";

type HistoricalRow=BomSnapshotRow & {serials?:string[];sourceRow?:number};
export function ImportedLom({rows,dual=false,locations}:{rows:HistoricalRow[];dual?:boolean;locations?:Locations|null}){
  return <section className="panel min-w-0 p-5">
    <h2 className="mb-4 font-bold">لیست قطعات دستگاه (LOM)</h2>
    <PaginatedTable showAll className="w-full text-right text-sm" head={<thead><tr>{["نام قطعه","پارت نامبر","تعداد",...(dual?["Node A","Node B","مشترک / نامشخص"]:["سریال‌ها"])].map(title =>
          <th className="whitespace-nowrap p-3" key={title}><bdi>{title}</bdi></th>
        )}</tr></thead>} rows={rows.map((row,index)=>{
          const serials=(row.serials??[]).map((serial,i)=>({serial,node:locations?.[String(row.sourceRow)]?.[i]??"unknown"}));
          const groups=dual?[serials.filter(s=>s.node==="A"),serials.filter(s=>s.node==="B"),
            serials.filter(s=>s.node==="shared"||s.node==="unknown")]:[serials];
          return <tr key={index} className="border-t border-border align-top hover:bg-muted/30">
            <td className="min-w-44 p-3"><bdi>{row.partName||"—"}</bdi></td>
            <td className="p-3"><bdi>{partNumberText(row.partNumber)}</bdi></td>
            <td className="p-3">{row.quantity?persianDigits(row.quantity):"—"}</td>
            {groups.map((group,column)=><td key={column} className="p-3">
              {group.length?group.map(({serial,node},i)=><div key={i} className="mb-1 whitespace-nowrap">
                {dual&&column===2&&<small className="me-2 rounded bg-muted px-1.5 py-0.5">{nodeLabels[node]}</small>}
                <bdi dir="ltr" className="font-mono text-xs">{serial}</bdi>
              </div>):<span className="text-muted-foreground">—</span>}
            </td>)}
          </tr>;
        })}/>
  </section>;
}
