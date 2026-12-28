import { TemplateEditor } from "@/modules/workflow/template-editor";
import { requireActor } from "@/modules/auth/service";
import { canAccessWorkspaceSection } from "@/modules/auth/workspace-access";
export default async function Page() {
  const actor = await requireActor();
  if (!canAccessWorkspaceSection("/workflow-settings", actor.permissions)) return <section className="panel space-y-3 p-6"><h1 className="text-xl font-bold">تنظیمات مراحل تولید</h1><p>دسترسی تنظیم قالب مراحل برای ادمین سامانه است؛ مدیریت گردش یک دستگاه از تب مراحل همان دستگاه انجام می‌شود.</p></section>;
  return <TemplateEditor/>;
}
