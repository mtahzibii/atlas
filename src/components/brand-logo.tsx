import Image from "next/image";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return <span className={`inline-flex shrink-0 items-center rounded-lg bg-[#f4f4f2] ${compact ? "px-2 py-2" : "px-3 py-3"}`}>
    <Image src="/brand/hpds-logo.jpg" alt="HPDS" width={476} height={106} priority unoptimized className={compact ? "h-auto w-24" : "h-auto w-36"}/>
  </span>;
}
