import { currentActor } from "@/modules/auth/service";
import { permissionKeys } from "@/modules/auth/policy";
import { AdminWorkspace } from "@/modules/admin/admin-workspace";
import { redirect } from "next/navigation";
export default async function AdminPage() {
  const actor = await currentActor();
  if(!actor) redirect("/login");
  if(!permissionKeys.filter(p=>!["catalog.manage","tested-parts.manage","tested-parts.status","production.manage","production.control","parts.manage","parts.approve","parts.replace","parts.disposition","workflow.execute","workflow.approve","workflow.control","workflow.configure","checklists.configure","documents.manage"].includes(p)).some(p=>actor.permissions.includes(p))) return <section className="panel p-8"><h1 className="text-xl font-bold">دسترسی مدیریت ندارید</h1><p className="mt-4 leading-8 text-muted-foreground">مشاهده اطلاعات تولید برای همه کاربران مجاز است؛ مدیریت کاربران و تنظیمات به نقش مرتبط نیاز دارد.</p></section>;
  return <AdminWorkspace permissions={actor.permissions}/>;
}
