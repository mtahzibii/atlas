import { api } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { customersWorkbook } from "@/modules/customers/export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return api(async () => {
    await requireActor();
    const workbook = await customersWorkbook(new URL(request.url).searchParams, 10000);
    return new Response(new Uint8Array(workbook), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="atlas-customers.xlsx"',
        "Cache-Control": "private, no-store",
      },
    });
  });
}
