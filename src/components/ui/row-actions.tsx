import Link from "next/link";
import { Eye, Pencil } from "lucide-react";

export const rowIcon = "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-primary transition-colors hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary/30";

type ActionProps = {label:string;edit?:boolean;title?:string} &
  ({href:string;onClick?:never}|{href?:never;onClick:()=>void});

export function RowAction({href,onClick,label,edit,title}:ActionProps){
  const props={className:rowIcon,title:title??(edit?"ویرایش":"مشاهده جزئیات"),"aria-label":label};
  const icon=edit?<Pencil size={16} aria-hidden/>:<Eye size={18} aria-hidden/>;
  return href!==undefined
    ? <Link {...props} href={href} prefetch={false}>{icon}</Link>
    : <button {...props} type="button" onClick={onClick}>{icon}</button>;
}
