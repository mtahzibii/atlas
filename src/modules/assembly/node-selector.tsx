import {Check,CircleDot,Cpu,Layers,HelpCircle} from "lucide-react";
import {persianDigits} from "@/lib/date";
import {nodeLabels,type PartNode} from "./nodes";

export type NodeProgress={node:PartNode;count:number;total:number;ready:number;errors:number};
export function NodeSelector({groups,active,choose,disabled,done}:{
  groups:NodeProgress[];active:PartNode|null;choose:(node:PartNode)=>void;disabled:boolean;done:boolean;
}){
  return <div className="sticky top-0 z-10 space-y-3 border-b border-border bg-card py-3">
    <p className="text-sm font-semibold" aria-live="polite">
      {active?<>{done?"نمایش قطعات":"در حال تکمیل قطعات"} <bdi className="text-primary">{nodeLabels[active]}</bdi></>:
        done?"برای مشاهده قطعات، نود را انتخاب کنید.":"ثبت قطعات را از کدام بخش شروع می‌کنید؟"}
    </p>
    <div role="group" aria-label="انتخاب نود" className="grid gap-2 sm:flex">
      {groups.map(({node,count,total,ready,errors})=>{
        const complete=total>0&&ready===total,selected=node===active;
        const Icon=node==="shared"?Layers:node==="unknown"?HelpCircle:Cpu;
        return <button key={node} type="button" disabled={disabled} aria-pressed={selected}
          onClick={()=>choose(node)} className="min-w-0 flex-1 rounded-xl border border-border px-3 py-2.5 text-start transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-primary aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:ring-1 aria-pressed:ring-primary">
          <span className="flex items-center gap-2">
            <span className={"rounded-lg p-2 "+(selected?"bg-primary text-primary-foreground":"bg-muted text-muted-foreground")}><Icon size={18}/></span>
            <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-1 sm:flex-col sm:items-start">
              <bdi className="text-sm font-bold">{node==="shared"?"قطعات مشترک":nodeLabels[node]}</bdi>
              <span className={errors?"text-xs text-danger":"text-xs text-muted-foreground"}>
                {errors?persianDigits(errors)+" خطا":total?persianDigits(ready)+" از "+persianDigits(total)+(done?" ثبت‌شده":" آماده"):count?"قطعات اختیاری":"بدون قطعه"}
              </span>
            </span>
            {complete&&<Check size={16} className="text-success" aria-label="کامل"/>}
            {selected&&<CircleDot size={16} className="text-primary" aria-label="انتخاب شده"/>}
          </span>
          <span className="mt-2 block h-1 overflow-hidden rounded-full bg-muted">
            <span className="block h-full bg-primary" style={{width:total?ready/total*100+"%":0}}/>
          </span>
        </button>;
      })}
    </div>
  </div>;
}
