import { ExternalLink } from "lucide-react";

export function CustomerWebsite({website,name}:{website:string;name:string}) {
  if(!/^https?:\/\//i.test(website) || !URL.canParse(website)) return <>—</>;
  return <a href={website} target="_blank" rel="noopener noreferrer"
    aria-label={"مشاهده وب‌سایت "+name+" در زبانه جدید"}
    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md py-1 text-primary underline-offset-4 hover:underline">
    مشاهده <ExternalLink size={14} aria-hidden/>
  </a>;
}
