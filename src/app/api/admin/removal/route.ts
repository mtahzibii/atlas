import { api, assertSameOrigin, jsonBody } from "@/lib/http";
import { removeProduction } from "@/modules/production/removal";

export async function POST(request:Request) {
  return api(async()=>{
    assertSameOrigin(request);
    return Response.json(await removeProduction(await jsonBody(request)));
  });
}
