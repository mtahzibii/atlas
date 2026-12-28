// Share only concurrent reads in this browser. Writes invalidate reads on both sides of the mutation.
const pending = new Map<string, ReturnType<typeof sendJson>>();

export function requestJson(url:string,method="GET",body?:unknown) {
  if (typeof window === "undefined") return sendJson(url,method,body);
  if (method !== "GET") {
    pending.clear();
    return sendJson(url,method,body).finally(()=>pending.clear());
  }
  const current = pending.get(url);
  if (current) return current;
  const read = sendJson(url).finally(()=>{
    if (pending.get(url) === read) pending.delete(url);
  });
  pending.set(url,read);
  return read;
}

async function sendJson(url:string,method="GET",body?:unknown) {
  const response = await fetch(url,{method,headers:{"Content-Type":"application/json"},...(body === undefined?{}:{body:JSON.stringify(body)})});
  const data = await response.json();
  if(!response.ok) throw new Error(data.error ?? "عملیات انجام نشد.");
  return data;
}
