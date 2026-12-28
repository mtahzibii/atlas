import { redirect } from "next/navigation";

export default async function PreviousDeviceLink({searchParams}: {
  searchParams: Promise<{id?:string;customer?:string}>;
}) {
  const {id,customer}=await searchParams;
  if (customer && /^[a-f0-9-]{36}$/i.test(customer)) redirect("/customers/"+customer+"?tab=units");
  redirect(id && /^\d+$/.test(id) ? "/units?productionId="+id : "/units");
}
