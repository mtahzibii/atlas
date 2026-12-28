type LoadingProps = { message?:string; compact?:boolean };

export function LoadingState({message="در حال بارگذاری اطلاعات…",compact=false}:LoadingProps) {
  return <span data-atlas-loading="" role="status" aria-live="polite" dir="rtl"
    className={compact?"inline-flex items-center gap-2 text-xs text-muted-foreground":"flex min-h-40 w-full flex-col items-center justify-center gap-3 px-3 py-6 text-center text-sm text-muted-foreground"}>
    <svg aria-hidden="true" viewBox="0 0 48 44" fill="none" className={compact?"size-6 shrink-0 text-primary":"h-11 w-12 text-primary"}>
      {[0,1,2].map(i=><g key={i} transform={`translate(0 ${i*14})`}>
        <rect x="3" y="2.5" width="42" height="11" rx="3.5" fill="var(--card)" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5"/>
        <path d="M10 6v4m4-4v4m4-4v4m4-4v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity=".6"/>
        <circle cx="36" cy="8" r="2.5" fill="var(--brand)" className="atlas-drive-light" style={{animationDelay:i*180+"ms"}}/>
      </g>)}
    </svg>
    {message}
  </span>;
}
