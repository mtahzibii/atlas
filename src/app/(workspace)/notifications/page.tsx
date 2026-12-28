import { PartsReview } from "@/modules/assembly/parts-review";
import { InboxList } from "@/components/inbox-list";
import { InboxRefresh } from "@/components/inbox-refresh";
import { Inbox } from "lucide-react";
import { UrlPagination } from "@/components/ui/pagination";
import { persianDigits } from "@/lib/date";
import { readPageSize } from "@/lib/pagination";
import { notificationHistory } from "@/modules/workflow/notifications";

export default async function NotificationsPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
  const [params, messages] = await Promise.all([searchParams,notificationHistory(false,true)]);
  const pending = messages.filter(message=>message.status==="در انتظار بررسی");
  if(params.change) {
    const change=pending.find(m=>m.id===params.change && m.stepRevision===undefined);
    return <section className="mx-auto max-w-4xl space-y-4">
      <a className="text-sm text-primary hover:underline" href="/notifications">بازگشت به صندوق پیام‌ها</a>
      {change?.unitId ? <PartsReview id={change.id} unitId={change.unitId} by={change.by} productionId={change.productionId}/> :
        <p role="status" className="panel p-5">این درخواست بررسی شده یا در دسترس شما نیست.</p>}
    </section>;
  }
  const open = params.filter==="pending";
  const inbox=messages.filter(m=>!m.dismissed);
  const replies=inbox.filter(m=>m.reply);
  const tabs=[
    {key:"",title:"همه پیام‌ها",items:inbox,empty:"پیامی دریافت نکرده‌اید."},
    {key:"pending",title:"در انتظار بررسی",items:pending,empty:"درخواستی در انتظار بررسی نیست."},
    {key:"replies",title:"پاسخ‌ها",items:replies,empty:"هنوز پاسخی دریافت نکرده‌اید."}
  ];
  const active=tabs.find(tab=>tab.key===params.filter)??tabs[0];
  const list=active.items;
  const size = readPageSize(params.pageSize);
  const page = Math.max(1,Math.min(Math.ceil(list.length/size),Math.floor(Number(params.page))||1));
  return <section className="mx-auto max-w-5xl space-y-5">
    <h1 className="flex items-center gap-2 text-xl font-bold"><Inbox size={22} className="text-primary" aria-hidden/>صندوق پیام‌ها</h1>
    <InboxRefresh/>
    <div className="panel min-w-0 px-3 py-2 sm:px-6 sm:py-4">
      <nav aria-label="فیلتر اعلان‌ها" className="atlas-section-nav text-sm">
        {tabs.map(tab=><a key={tab.key} aria-current={tab===active?"page":undefined}
          href={tab.key?"/notifications?filter="+tab.key:"/notifications"}>
          {tab.title}<span className={"rounded-full px-2 py-0.5 text-xs tabular-nums "+(tab===active?"bg-primary/10 text-primary":"bg-muted text-muted-foreground")}>{persianDigits(tab.items.length)}</span>
        </a>)}
      </nav>
      {!list.length && <p className="py-12 text-center text-sm text-muted-foreground">{active.empty}</p>}
      {list.length>0 && <InboxList key={active.key+":"+page+":"+size} items={list.slice((page-1)*size,page*size)} pendingOnly={open}/>}
      {list.length>size && <UrlPagination base="/notifications" query={active.key?"filter="+active.key:""} page={page} size={size} total={list.length}/>}
    </div>
  </section>;
}
