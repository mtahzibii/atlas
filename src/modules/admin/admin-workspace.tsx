"use client";
import dynamic from "next/dynamic";
import { AccessPanel } from "./access-panel";
import { DeviceWorkflows } from "./device-workflows-panel";
import { PaginatedTable } from "@/components/ui/pagination";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { Plus, Users, ShieldCheck, Settings2, Pencil, KeyRound, X, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestJson } from "@/modules/auth/client";
import { isSystemPermission, permissionKeys, securitySchema, type Permission } from "@/modules/auth/policy";
import { userSchema, roleSchema } from "./schemas";
import { jalaliDate, persianDigits } from "@/lib/date";
import { menuPaths, menuLabels, defaultHiddenMenus } from "@/modules/auth/workspace-menu";
const ChecklistEditor = dynamic(()=>import("@/modules/checklists/editor").then(m=>m.ChecklistEditor), {loading:()=> <LoadingState/>});
type Role = {id:string;code:string;name:string;hiddenMenus:string[];permissions:string[]};
type User = {id:string;username:string;displayName:string;active:boolean;roles:{role:Role}[]};
type Security = z.infer<typeof securitySchema>;
type Overview = {principalId?:string;users:User[];roles:Role[];security:Security|null};
const permissionNames:Record<Permission,string> = {"documents.manage":"مدیریت اسناد مشترک و نسخه‌ها","checklists.configure":"مدیریت قالب چک‌لیست و مراجع قطعات","workflow.execute":"اجرای مراحل تولید","workflow.approve":"تأیید مراحل تولید","workflow.control":"مدیریت گردش دستگاه","workflow.configure":"تنظیم قالب مراحل","parts.manage":"ثبت نصب و سریال قطعات","parts.approve":"تأیید تغییر LOM دستگاه","parts.replace":"تعویض و خروج قطعه","parts.disposition":"بررسی وضعیت قطعه برگشتی","production.manage":"ثبت سفارش و مشخصات دستگاه","production.delivery":"تحویل به انبار، تحویل به مشتری و ویرایش تاریخ تحویل","production.summary":"ویرایش مشخصات تولید و محصول","checklists.reorder":"تغییر ترتیب آیتم‌های چک‌لیست","production.control":"کنترل تولید و تخصیص دستگاه","tested-parts.manage":"ثبت قطعات تست‌شده و لاگ‌ها","tested-parts.status":"تغییر وضعیت قطعات تست‌شده","catalog.manage":"مدیریت کاتالوگ و LOM","users.manage":"مدیریت کاربران","roles.manage":"مدیریت نقش‌ها","audit.read":"مشاهده تاریخچه تغییرات","settings.manage":"تنظیمات امنیت"};
const labels:Record<string,string> = {TEST_BATCH_CREATED:"ثبت گروه قطعات تست‌شده",TESTED_PART_CHANGED:"اصلاح سریال یا وضعیت قطعه",USER_CREATED:"ساخت کاربر",USER_UPDATED:"ویرایش کاربر",ROLE_CREATED:"ساخت نقش",ROLE_UPDATED:"ویرایش نقش",PASSWORD_RESET:"بازنشانی رمز",PASSWORD_CHANGED:"تغییر رمز",SECURITY_UPDATED:"تغییر تنظیمات امنیت",LOGIN_SUCCEEDED:"ورود موفق",LOGIN_FAILED:"ورود ناموفق",LOGIN_BLOCKED:"ورود مسدود",LOGOUT:"خروج",SESSION_ACTIVITY:"تمدید فعالیت نشست",SESSIONS_REVOKED:"بستن نشست‌ها",SEED_CREATED:"ایجاد داده اولیه"};
const userFormSchema = userSchema.extend({password:z.string().default("")});
export function AdminWorkspace({permissions,isAdmin}:{permissions:string[];isAdmin?:boolean}) {
  const router = useRouter();
  const can = (p:Permission)=>permissions.includes(p);
  const available = [{id:"users",label:"کاربران",permission:"users.manage",icon:Users},{id:"roles",label:"نقش‌ها",permission:"roles.manage",icon:ShieldCheck},{id:"security",label:"تنظیمات امنیت",permission:"settings.manage",icon:Settings2}].filter(t=>permissions.includes(t.permission));
  if(isAdmin && can("checklists.configure")) available.push({id:"checklists",label:"چک‌لیست‌های تولید",permission:"checklists.configure",icon:ShieldCheck});
  if(isAdmin)available.push({id:"editions",label:"تنظیمات LOM",permission:"settings.manage",icon:Settings2});
  if(isAdmin)available.push({id:"devices",label:"گردش تولید دستگاه‌ها",permission:"",icon:Settings2});
  const [tab,setTab] = useState(available[0]?.id??"users");
  const [data,setData] = useState<Overview>({users:[],roles:[],security:null});
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [filter,setFilter] = useState("");
  const [roleFilter,setRoleFilter] = useState("");
  const [editingUser,setEditingUser] = useState<User|null>(null);
  const [confirmedPermissions, setConfirmedPermissions] = useState("");
  const [editingRole,setEditingRole] = useState<Role|null>(null);
  const [resetUser,setResetUser] = useState<User|null>(null);
  const userDialog = useRef<HTMLDialogElement>(null),roleDialog=useRef<HTMLDialogElement>(null),resetDialog=useRef<HTMLDialogElement>(null);
  const load = useCallback(async()=>{setLoading(true);try{setData(await requestJson("/api/admin/overview"));setError("");}catch(e){setError((e as Error).message);}finally{setLoading(false);}},[]);
  useEffect(()=>{void load();},[load]);
  const userForm = useForm<z.input<typeof userFormSchema>,unknown,z.output<typeof userFormSchema>>({resolver:zodResolver(userFormSchema),defaultValues:{username:"",displayName:"",active:true,roleIds:[],password:""}});
  const roleForm = useForm<z.input<typeof roleSchema>,unknown,z.output<typeof roleSchema>>({resolver:zodResolver(roleSchema),defaultValues:{code:"",name:"",permissions:[]}});
  const [resetValue,setResetValue] = useState("");
  const [saving,setSaving] = useState(false);
  const [dialogError,setDialogError] = useState("");
  function openUser(user:User|null) {setEditingUser(user);setDialogError("");setRoleFilter("");userForm.reset({username:user?.username??"",displayName:user?.displayName??"",active:user?.active??true,roleIds:user?.roles.map(r=>r.role.id)??[],password:""});userDialog.current?.showModal();}
  const selectedPermissions = roleForm.watch("permissions") ?? [];
  const addedPermissions = selectedPermissions.filter(key => !editingRole?.permissions.includes(key));
  const removedPermissions = (editingRole?.permissions ?? []).filter(key => !selectedPermissions.includes(key as Permission));
  const permissionChange = JSON.stringify([addedPermissions, removedPermissions]);
  const hasPermissionChange = addedPermissions.length + removedPermissions.length > 0;
  const permissionsReady = !hasPermissionChange || confirmedPermissions === permissionChange;
  function openRole(role:Role|null) {setEditingRole(role);setConfirmedPermissions("");setDialogError("");roleForm.reset({code:role?.code??"",name:role?.name??"",hiddenMenus:menuPaths.filter(path => (role?.hiddenMenus ?? defaultHiddenMenus).includes(path)),permissions:(role?.permissions??[]).filter(p=>!isSystemPermission(p)) as Permission[]});roleDialog.current?.showModal();}
  const columns = useMemo<ColumnDef<User>[]>(()=>[
    {accessorKey:"displayName",header:"نام کاربر"},
    {accessorKey:"username",header:"نام کاربری",cell:c=><span dir="ltr" className="latin">{String(c.getValue())}</span>},
    {id:"roles",accessorFn:u=>u.roles.map(r=>r.role.name).join("، "),header:"نقش‌ها"},
    {id:"active",accessorFn:u=>u.active?"فعال":"غیرفعال",header:"وضعیت",cell:c=><span className={`rounded-lg px-3 py-1 ${c.row.original.active?"bg-teal-50 text-success":"bg-muted text-muted-foreground"}`}>{String(c.getValue())}</span>},
    {id:"actions",header:"اقدام",cell:c=>c.row.original.id===data.principalId?<span className="rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary">مدیر اصلی</span>:<div className="flex gap-2"><Button variant="outline" aria-label={`ویرایش ${c.row.original.username}`} onClick={()=>openUser(c.row.original)}><Pencil size={16}/></Button><Button variant="outline" aria-label={`بازنشانی رمز ${c.row.original.username}`} onClick={()=>{setResetUser(c.row.original);setResetValue("");setDialogError("");resetDialog.current?.showModal();}}><KeyRound size={16}/></Button></div>},
  // Functions intentionally read the current role list when the dialog opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ],[data.principalId]);
  const table = useReactTable({data:data.users,columns,state:{globalFilter:filter},onGlobalFilterChange:setFilter,getCoreRowModel:getCoreRowModel(),getFilteredRowModel:getFilteredRowModel(),getSortedRowModel:getSortedRowModel()});
  async function save(url:string,method:string,payload:unknown,dialog:HTMLDialogElement|null) {setSaving(true);setDialogError("");try{await requestJson(url,method,payload);dialog?.close();if (url.startsWith("/api/admin/roles")) router.refresh();setNotice("تغییرات ذخیره و در تاریخچه ثبت شد.");await load();}catch(e){setDialogError((e as Error).message);}finally{setSaving(false);}}
  return <div className="space-y-6"><div><p className="eyebrow mb-2">مدیریت / کاربران و امنیت</p><h1 className="text-3xl font-bold">مدیریت سامانه</h1><p className="mt-3 text-sm text-muted-foreground">مدیریت سامانه در اختیار مدیر اصلی است. برای تنظیم دسترسی مدیر تولید و کارشناسان، از بخش نقش‌ها استفاده کنید.</p></div>
    {notice&&<Toast message={notice}/>}{error&&<div role="alert" className="panel p-4 text-danger">{error}<Button variant="outline" className="mr-4" onClick={()=>void load()}>تلاش دوباره</Button></div>}
    <div className="panel overflow-hidden"><div className="atlas-section-nav px-4" role="group" aria-label="بخش‌های مدیریت">{available.map(t=><button key={t.id} aria-pressed={tab===t.id} className="text-sm" onClick={()=>{setTab(t.id);setNotice("");}}><t.icon size={18}/>{t.label}</button>)}</div>
    {loading?<LoadingState message="در حال بارگذاری..."/>:<div className="p-5 md:p-6">
    {tab==="users"&&can("users.manage")&&<><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><label className="flex w-full max-w-sm items-center gap-2"><Search size={19}/><Input aria-label="جستجوی کاربران" placeholder="جستجوی نام، نقش یا نام کاربری..." value={filter} onChange={e=>setFilter(e.target.value)}/></label><Button onClick={()=>openUser(null)}><Plus size={18}/>کاربر جدید</Button></div><div className="overflow-x-auto"><PaginatedTable className="w-full min-w-160 text-right text-sm" head={<thead>{table.getHeaderGroups().map(g=><tr key={g.id}>{g.headers.map(h=><th scope="col" key={h.id} className="border-b border-border p-3"><button className="min-h-11 text-right" onClick={h.column.getToggleSortingHandler()}>{flexRender(h.column.columnDef.header,h.getContext())}{h.column.getIsSorted()==="asc"?" ↑":h.column.getIsSorted()==="desc"?" ↓":""}</button></th>)}</tr>)}</thead>} rows={table.getRowModel().rows.map(r=><tr key={r.id} className="border-b border-border">{r.getVisibleCells().map(c=><td key={c.id} className="p-3 leading-7">{flexRender(c.column.columnDef.cell,c.getContext())}</td>)}</tr>)} />{!table.getRowModel().rows.length&&<p className="py-10 text-center text-sm text-muted-foreground">کاربری با این مشخصات پیدا نشد.</p>}</div><p className="mt-4 text-xs leading-7 text-muted-foreground">کاربران حذف نمی‌شوند؛ غیرفعال‌سازی و تغییر نقش، نشست‌های قبلی کاربر را می‌بندد. آخرین ادمین فعال قابل غیرفعال‌سازی نیست.</p></>}
    {tab==="roles"&&can("roles.manage")&&<><div className="mb-5 flex items-center justify-between"><h2 className="font-bold">نقش‌ها و مجوزهای مدیریت</h2><Button onClick={()=>openRole(null)}><Plus size={18}/>نقش جدید</Button></div><div className="grid gap-4 md:grid-cols-2">{data.roles.map(role=><article key={role.id} className="rounded-xl border border-border p-5"><div className="flex items-center justify-between"><h3 className="font-bold">{role.code==="ADMIN"?"مدیر اصلی سامانه":role.name}</h3>{role.code==="ADMIN"?<span className="rounded-lg bg-primary/10 p-2 text-xs text-primary">محافظت‌شده</span>:<Button variant="outline" aria-label={`ویرایش نقش ${role.name}`} onClick={()=>openRole(role)}><Pencil size={16}/></Button>}</div><p dir="ltr" className="latin my-3 text-xs text-muted-foreground">{role.code}</p><p className="text-xs leading-7 text-muted-foreground">{role.code==="ADMIN"?"دسترسی کامل به همهٔ بخش‌ها، مدیریت حساب‌ها، نقش‌ها و امنیت. این نقش قابل واگذاری نیست.":role.permissions.some(p=>!isSystemPermission(p))?role.permissions.filter(p=>!isSystemPermission(p)).map(p=>permissionNames[p as Permission]??p).join("، "):"مشاهده اطلاعات تولید؛ مجوز عملیات تولید در مراحل بعد تنظیم می‌شود."}</p></article>)}</div></>}
    {tab==="checklists"&&isAdmin&&<ChecklistEditor/>}
    {tab==="editions"&&isAdmin&&<EditionSettings/>}
    {tab==="devices"&&isAdmin&&<DeviceWorkflows/>}
    {tab==="security"&&data.security&&<div className="grid items-start gap-8 xl:grid-cols-[minmax(17rem,1fr)_minmax(0,1.6fr)]"><SecurityForm initial={data.security} onSaved={()=>{setNotice("تنظیمات امنیت ذخیره شد.");void load();}}/><AccessPanel/></div>}
    </div>}</div>
    <dialog ref={userDialog} aria-labelledby="user-dialog-title" className="m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-2xl border border-border bg-card p-6 text-foreground backdrop:bg-slate-950/50"><div className="mb-5 flex items-center justify-between"><h2 id="user-dialog-title" className="text-xl font-bold">{editingUser?"ویرایش کاربر":"کاربر جدید"}</h2><Button variant="ghost" aria-label="بستن فرم کاربر" onClick={()=>userDialog.current?.close()}><X size={19}/></Button></div><form className="space-y-4" onSubmit={userForm.handleSubmit(v=>void save(`/api/admin/users${editingUser?`/${editingUser.id}`:""}`,editingUser?"PATCH":"POST",v,userDialog.current))}>
    {([{key:"displayName",label:"نام نمایشی"},{key:"username",label:"نام کاربری"}] as const).map(f=><div key={f.key}><label htmlFor={`user-${f.key}`} className="mb-2 block text-sm">{f.label}</label><Input id={`user-${f.key}`} dir={f.key==="username"?"ltr":undefined} {...userForm.register(f.key)}/>{userForm.formState.errors[f.key]&&<p className="text-xs text-danger">{userForm.formState.errors[f.key]?.message}</p>}</div>)}
    {!editingUser&&<div><label htmlFor="initial-password" className="mb-2 block text-sm">رمز اولیه (حداقل ۱۲ کاراکتر)</label><Input id="initial-password" type="password" dir="ltr" autoComplete="new-password" {...userForm.register("password")}/></div>}
    <fieldset className="rounded-xl border border-border p-4"><legend className="px-2 text-sm">نقش‌ها (چند انتخاب)</legend><Input aria-label="جستجوی نقش‌های کاربر" placeholder="جستجوی نقش..." value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}/><div className="mt-3 max-h-56 overflow-auto">{data.roles.filter(r=>r.code!=="ADMIN").filter(r=>r.name.includes(roleFilter)||r.code.toLowerCase().includes(roleFilter.toLowerCase())).map(role=><label key={role.id} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5 accent-primary" value={role.id} {...userForm.register("roleIds")}/>{role.name}</label>)}</div>{userForm.formState.errors.roleIds&&<p className="text-xs text-danger">{userForm.formState.errors.roleIds.message}</p>}</fieldset><label className="flex min-h-11 items-center gap-3 text-sm"><input className="size-5 accent-primary" type="checkbox" {...userForm.register("active")}/>حساب فعال</label>
    {editingUser&&<p className="text-xs leading-7 text-warning">با ذخیره، نشست‌های این کاربر بسته می‌شوند. برای غیرفعال‌کردن، تیک «حساب فعال» را بردارید.</p>}{dialogError&&<p role="alert" className="text-sm text-danger">{dialogError}</p>}<Button type="submit" disabled={saving}>{saving?"در حال ذخیره...":"ذخیره کاربر"}</Button></form></dialog>
    <dialog ref={roleDialog} aria-labelledby="role-dialog-title" className="max-h-[90dvh] overflow-y-auto m-auto w-[calc(100%_-_2rem)] max-w-lg rounded-2xl border border-border bg-card p-6 text-foreground backdrop:bg-slate-950/50"><div className="mb-5 flex items-center justify-between"><h2 id="role-dialog-title" className="text-xl font-bold">{editingRole?"ویرایش نقش":"نقش جدید"}</h2><Button variant="ghost" aria-label="بستن فرم نقش" onClick={()=>roleDialog.current?.close()}><X size={19}/></Button></div><form className="space-y-4" onSubmit={roleForm.handleSubmit(v=>permissionsReady && void save(`/api/admin/roles${editingRole?`/${editingRole.id}`:""}`,editingRole?"PATCH":"POST",v,roleDialog.current))}><label className="block text-sm">عنوان نقش<Input className="mt-2" {...roleForm.register("name")}/></label><label className="block text-sm">کد نقش<Input className="mt-2" dir="ltr" readOnly={!!editingRole} {...roleForm.register("code")}/></label>{Object.values(roleForm.formState.errors).map((e,i)=><p key={i} className="text-xs text-danger">{e.message}</p>)}<fieldset className="rounded-xl border border-border p-3"><legend className="px-2 text-sm">نمایش منوها</legend><p className="mb-2 text-xs text-muted-foreground">این گزینه‌ها فقط نمایش منو را تغییر می‌دهند. مجوز انجام هر عملیات را جداگانه تعیین کنید.</p><div className="grid gap-x-3 sm:grid-cols-2">{menuPaths.filter(path=>path!=="/admin").map(path => <label key={path} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-primary" checked={!(roleForm.watch("hiddenMenus") ?? []).includes(path)} onChange={event => {
      const hidden = roleForm.getValues("hiddenMenus") ?? [];
      roleForm.setValue("hiddenMenus", event.target.checked ? hidden.filter(item => item !== path) : [...hidden, path], { shouldDirty: true });
    }}/>{menuLabels[path]}</label>)}</div></fieldset><fieldset><legend className="mb-2 text-sm">مجوزهای عملیاتی</legend>{permissionKeys.filter(p=>!isSystemPermission(p)).map(p=><label key={p} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" value={p} className="size-5 accent-primary" {...roleForm.register("permissions", { onChange: () => setConfirmedPermissions("") })}/>{permissionNames[p]}</label>)}</fieldset>{dialogError&&<p role="alert" className="text-sm text-danger">{dialogError}</p>}{hasPermissionChange && <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3 text-xs"><h3 className="text-sm font-semibold">بازبینی تغییر مجوزها</h3>{addedPermissions.length > 0 && <p>افزوده می‌شود · {addedPermissions.map(key => permissionNames[key]).join("، ")}</p>}{removedPermissions.length > 0 && <p>حذف می‌شود · {removedPermissions.map(key => permissionNames[key as Permission] ?? key).join("، ")}</p>}<label className="flex items-center gap-2"><input type="checkbox" checked={permissionsReady} onChange={event => setConfirmedPermissions(event.target.checked ? permissionChange : "")}/>تغییر مجوزها را بررسی کردم</label></div>}<Button disabled={saving || !permissionsReady} type="submit">ذخیره نقش</Button></form></dialog>
    <dialog ref={resetDialog} aria-labelledby="reset-title" className="m-auto w-[calc(100%_-_2rem)] max-w-lg rounded-2xl border border-border bg-card p-6 text-foreground backdrop:bg-slate-950/50"><h2 id="reset-title" className="mb-4 text-xl font-bold">بازنشانی رمز {resetUser?.displayName}</h2><p className="mb-4 text-sm leading-8 text-muted-foreground">با تایید، رمز قبلی عوض و همه نشست‌های کاربر بسته می‌شوند.</p><label htmlFor="reset-password" className="mb-2 block text-sm">رمز جدید (حداقل ۱۲ کاراکتر)</label><Input id="reset-password" dir="ltr" type="password" autoComplete="new-password" value={resetValue} onChange={e=>setResetValue(e.target.value)}/>{dialogError&&<p role="alert" className="my-3 text-sm text-danger">{dialogError}</p>}<div className="mt-5 flex gap-3"><Button disabled={saving} onClick={()=>resetUser&&void save(`/api/admin/users/${resetUser.id}/password`,"POST",{password:resetValue},resetDialog.current)}>تایید بازنشانی</Button><Button variant="outline" onClick={()=>resetDialog.current?.close()}>انصراف</Button></div></dialog>
  </div>;
}
function EditionSettings(){
  const [rows,setRows]=useState<{version:number;count:number;active:boolean}[]>([]);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const endpoint="/api/production/lom-editions";
  const update=useCallback(async (body?:{version:number;active:boolean})=>{
    setBusy(true);setError("");
    try{setRows(await requestJson(endpoint,body?"POST":"GET",body));}
    catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  },[]);
  useEffect(()=>{void update()},[update]);
  return <section className="max-w-3xl space-y-3" aria-busy={busy}>
    <h2 className="font-bold">نسخه‌های استاندارد LOM</h2>
    <p className="text-sm leading-7 text-muted-foreground">نسخه غیرفعال از کاتالوگ و انتخاب سفارش جدید پنهان می‌شود. قطعات و سوابق دستگاه‌های قبلی بدون تغییر می‌مانند.</p>
    {error && <div role="alert" className="text-sm text-danger">{error} <button onClick={()=>void update()}>تلاش دوباره</button></div>}
    {!rows.length && busy && <LoadingState message="دریافت نسخه‌ها…"/>}
    <div className="divide-y divide-border rounded-xl border border-border">
      {rows.map(({version,count,active})=><div key={version} className="flex items-center justify-between gap-3 p-4 text-sm">
        <div><strong>نسخه استاندارد {version.toLocaleString("fa-IR")}</strong><p className="mt-1 text-xs text-muted-foreground">{count.toLocaleString("fa-IR")} مدل محصول</p></div>
        <label className="flex cursor-pointer items-center gap-2"><span>{active?"فعال":"غیرفعال"}</span><input type="checkbox" role="switch" aria-label={"نسخه استاندارد "+version} className="size-5 accent-primary" checked={active} disabled={busy} onChange={()=>void update({version,active:!active})}/></label>
      </div>)}
    </div>
  </section>;
}
function SecurityForm({initial,onSaved}:{initial:Security;onSaved:()=>void}) {
  const [error,setError] = useState("");
  const {register,handleSubmit,formState:{errors,isSubmitting}} = useForm<Security>({resolver:zodResolver(securitySchema),defaultValues:initial});
  return <form className="max-w-lg space-y-5" onSubmit={handleSubmit(async v=>{setError("");try{await requestJson("/api/admin/security","PATCH",v);onSaved();}catch(e){setError((e as Error).message);}})}><h2 className="font-bold">سیاست ورود و نشست</h2>{([{key:"idleMinutes",label:"خروج پس از عدم فعالیت (دقیقه)"},{key:"maxFailures",label:"تعداد تلاش ناموفق پیش از قفل"},{key:"lockMinutes",label:"مدت قفل موقت (دقیقه)"}] as const).map(f=><div key={f.key}><label htmlFor={f.key} className="mb-2 block text-sm">{f.label}</label><Input id={f.key} type="number" dir="ltr" {...register(f.key,{valueAsNumber:true})}/>{errors[f.key]&&<p className="mt-2 text-xs text-danger">{errors[f.key]?.message}</p>}</div>)}<p className="text-xs leading-7 text-muted-foreground">حداکثر عمر هر نشست ۲۴ ساعت است. مقادیر جدید روی نشست‌های فعلی هم اعمال می‌شوند.</p>{error&&<p role="alert" className="text-sm text-danger">{error}</p>}<Button disabled={isSubmitting} type="submit">ذخیره تنظیمات امنیت</Button></form>;
}
