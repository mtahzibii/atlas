export async function requestJson(url:string,method="GET",body?:unknown) {
  const response = await fetch(url,{method,headers:{"Content-Type":"application/json"},...(body === undefined?{}:{body:JSON.stringify(body)})});
  const data = await response.json();
  if(!response.ok) throw new Error(data.error ?? "عملیات انجام نشد.");
  return data;
}
