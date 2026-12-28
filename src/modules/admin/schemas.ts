import { menuPaths } from "@/modules/auth/workspace-menu";
import { z } from "zod";
import { passwordSchema, permissionKeys, usernameSchema } from "@/modules/auth/policy";
export const userSchema = z.object({ username:usernameSchema, displayName:z.string().trim().min(2,"نام نمایشی را وارد کنید.").max(100), active:z.boolean(), roleIds:z.array(z.string().uuid()).min(1,"حداقل یک نقش انتخاب کنید.").max(30) });
export const createUserSchema = userSchema.extend({password:passwordSchema});
export const roleSchema = z.object({code:z.string().trim().regex(/^[A-Z][A-Z0-9_]{2,39}$/,"کد نقش باید با حروف بزرگ لاتین باشد."), name:z.string().trim().min(2,"عنوان نقش را وارد کنید.").max(80,"عنوان نقش بیش از حد طولانی است."), hiddenMenus:z.array(z.enum(menuPaths)).optional(), permissions:z.array(z.enum(permissionKeys)).max(permissionKeys.length)});
export const resetPasswordSchema = z.object({password:passwordSchema});
