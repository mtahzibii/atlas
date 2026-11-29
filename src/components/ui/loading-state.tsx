import { LoaderCircle } from "lucide-react";

export function LoadingState({message="در حال بارگذاری اطلاعات…",compact=false}:{message?:string;compact?:boolean}) {
  return <span role="status" aria-live="polite" className={compact?"inline-flex items-center gap-2 text-xs text-muted-foreground":"flex w-full items-center justify-center gap-3 rounded-lg py-6 text-sm text-muted-foreground"}><LoaderCircle size={compact?16:22} aria-hidden="true" className="shrink-0 animate-spin text-primary"/>{message}</span>;
}
