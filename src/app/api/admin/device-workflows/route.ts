import {api,assertSameOrigin,jsonBody} from "@/lib/http";
import {deviceWorkflows,startDeviceWorkflow} from "@/modules/admin/device-workflows";

export async function GET(){
  return api(async()=>Response.json(await deviceWorkflows(),{headers:{"Cache-Control":"no-store"}}));
}
export async function POST(request:Request){
  return api(async()=>{
    assertSameOrigin(request);
    return Response.json(await startDeviceWorkflow(await jsonBody(request)));
  });
}
