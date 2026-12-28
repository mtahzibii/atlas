"use client";
import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {requestJson} from "@/modules/auth/client";
import {persianDigits} from "@/lib/date";

type Person={username:string; displayName:string};
type Status={
  sessions:{id:string;current:boolean;lastSeenAt:string;user:Person}[];
  locked:(Person & {id:string;until:string})[];
};
type Action={action:"unlock";userId:string}|{action:"revoke";sessionId:string}|{action:"revokeOthers"};
const time=(date:string)=>new Date(date).toLocaleString("fa-IR",{timeZone:"Asia/Tehran",dateStyle:"short",timeStyle:"short"});
function Account({user}:{user:Person}){
  return <p className="font-medium">{user.displayName} <bdi dir="ltr" className="latin text-xs text-muted-foreground">{user.username}</bdi></p>;
}
export function AccessPanel(){
  const [status,setStatus]=useState<Status>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [pending,setPending]=useState<{body:Action;title:string;description:string}>();
  const dialog=useRef<HTMLDialogElement>(null);

  async function refresh(body?:Action){
    setBusy(true);setError("");setNotice("");
    try{
      if(body){
        await requestJson("/api/admin/access","POST",body);
        setNotice(body.action==="unlock"?"قفل موقت حساب برداشته شد.":"نشست‌های انتخاب‌شده بسته شدند.");
      }
      setStatus(await requestJson("/api/admin/access"));
    }catch(e){ setError((e as Error).message); }
    finally{setBusy(false);}
  }
  useEffect(()=>{void refresh();},[]);
  function confirmAction(body:Action,title:string,description:string){
    setPending({body,title,description});
    dialog.current?.showModal();
  }
  return <section className="min-w-0 space-y-4 rounded-xl border border-border p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold">نشست‌های فعال {status&&persianDigits(status.sessions.length)}</h2>
      <Button variant="outline" disabled={busy} onClick={()=>void refresh()}>به‌روزرسانی</Button>
    </div>
    {error&&<p role="alert" className="text-danger">{error}</p>}
    <p role="status" className="text-xs text-muted-foreground">{busy?"در حال دریافت اطلاعات…":notice}</p>
    {status&&<>
      <ul className="max-h-80 divide-y divide-border overflow-auto">
        {status.sessions.map(s=><li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="break-words"><Account user={s.user}/><p className="mt-1 text-xs text-muted-foreground">آخرین فعالیت · {time(s.lastSeenAt)}</p></div>
          {s.current?<span className="text-xs text-primary">نشست فعلی شما</span>:
          <Button variant="outline" disabled={busy} onClick={()=>confirmAction({action:"revoke",sessionId:s.id},"بستن نشست",`نشست ${s.user.username} با آخرین فعالیت در ${time(s.lastSeenAt)} بسته می‌شود. کاربر باید دوباره وارد شود.`)}>بستن نشست</Button>}
        </li>)}
      </ul>
      {status.sessions.some(s=>!s.current)&&<Button disabled={busy} variant="outline" onClick={()=>confirmAction({action:"revokeOthers"},"بستن همهٔ نشست‌های دیگر","همهٔ کاربران و دستگاه‌های دیگر شما از سامانه خارج می‌شوند. تغییرات ذخیره‌نشده ممکن است از دست بروند. نشست فعلی باز می‌ماند.")}>بستن همهٔ نشست‌های دیگر</Button>}
      <h2 className="border-t border-border pt-4 font-bold">حساب‌های موقتاً قفل‌شده</h2>
      {!status.locked.length&&<p className="text-xs text-muted-foreground">هیچ حساب فعالی قفل نیست.</p>}
      {status.locked.map(u=><div key={u.id} className="flex flex-wrap items-center justify-between gap-2">
        <div><Account user={u}/><p className="text-xs text-muted-foreground">تا {time(u.until)}</p></div>
        <Button disabled={busy} variant="outline" onClick={()=>confirmAction({action:"unlock",userId:u.id},"رفع قفل موقت",`کاربر ${u.username} می‌تواند دوباره با رمز فعلی خود وارد شود.`)}>رفع قفل</Button>
      </div>)}
    </>}
    <dialog ref={dialog} aria-labelledby="access-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-card p-6 text-foreground backdrop:bg-slate-950/50">
      <h3 id="access-title" className="font-bold">{pending?.title}</h3>
      <p className="my-4 leading-7">{pending?.description}</p>
      <div className="flex gap-2"><Button variant="outline" onClick={()=>dialog.current?.close()}>انصراف</Button>
      <Button disabled={busy} onClick={()=>{dialog.current?.close();if(pending)void refresh(pending.body);}}>تأیید</Button></div>
    </dialog>
  </section>;
}
