import {RowAction} from "@/components/ui/row-actions";
import {RemoveProduction} from "@/components/remove-production";
import {detailHref} from "@/lib/list-navigation";

export function canEditProduction(kind:"orders"|"units",status:string){
  return status!=="CANCELLED" && status!==(kind==="orders"?"COMPLETED":"DELIVERED");
}

export function ProductionActions({kind,id,status,returnTo,canManage,canDelete,name}:{
  kind:"orders"|"units";id:string;status:string;returnTo:string;canManage:boolean;canDelete:boolean;name?:string;
}){
  const path="/"+kind+"/"+id;
  const subject=kind==="orders"?"سفارش":"دستگاه";
  return <div className="flex w-fit items-center gap-0.5">
    <RowAction href={detailHref(path,returnTo)} label={name?"مشاهده جزییات "+subject+" "+name:"مشاهده جزییات"}/>
    {canManage && canEditProduction(kind,status) &&
      <RowAction edit href={detailHref(path+"?edit=1",returnTo)} title={"ویرایش "+subject} label={"ویرایش "+subject+(name?" "+name:"")}/>}
    {canDelete && <RemoveProduction kind={kind} id={id}/>}
  </div>;
}
