import type { Prisma } from "@/generated/prisma/client";
import { z } from "zod";

export const editionKey = "catalog.disabledEditions";
export async function disabledEditions(db:Prisma.TransactionClient) {
  const setting=await db.systemSetting.findUnique({where:{key:editionKey},select:{value:true}});
  return z.array(z.number().int().positive()).parse(setting?.value ?? []);
}
