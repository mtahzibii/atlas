import { PasswordForm } from "@/modules/auth/password-form";
import { requireActor } from "@/modules/auth/service";
export default async function Account() { await requireActor(); return <div className="space-y-6"><h1 className="text-3xl font-bold">تغییر رمز عبور</h1><PasswordForm/></div>; }
