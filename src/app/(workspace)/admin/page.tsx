import { currentActor } from "@/modules/auth/service";
import { canAccessWorkspaceSection } from "@/modules/auth/workspace-access";
import { AdminWorkspace } from "@/modules/admin/admin-workspace";
import { redirect } from "next/navigation";
export default async function AdminPage() {
  const actor = await currentActor();
  if(!actor) redirect("/login");
  if(!canAccessWorkspaceSection("/admin", actor.permissions)) return <section className="panel p-8"><h1 className="text-xl font-bold">دسترسی مدیریت ندارید</h1><p className="mt-4 leading-8 text-muted-foreground">مشاهده اطلاعات تولید برای همه کاربران مجاز است؛ مدیریت کاربران و تنظیمات به نقش مرتبط نیاز دارد.</p></section>;
  return <AdminWorkspace isAdmin={actor.roleCodes.includes("ADMIN")} permissions={actor.permissions}/>;
}
