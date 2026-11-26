import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpLeft, Construction, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
const sections: Record<string, { title: string; milestone: string; description: string }> = {
  orders: { title: "سفارش‌های تولید", milestone: "M4", description: "سفارش مشتری، هدف تولید و دستگاه‌های هر سفارش در این بخش مدیریت می‌شوند." },
  units: { title: "دستگاه‌ها", milestone: "M4", description: "شناسنامه کامل هر دستگاه، قطعات، مراحل و تاریخچه در یک نمای یکپارچه." },
  "tested-parts": { title: "قطعات تست‌شده", milestone: "M3", description: "ثبت گروهی سریال‌ها، فایل لاگ و نتیجه تست قطعات پیش از نصب." },
  reports: { title: "گزارش‌ها", milestone: "M8", description: "شاخص‌های تولید و وضعیت سفارش‌ها با خروجی Excel و PDF." },
  admin: { title: "مدیریت سامانه", milestone: "M1", description: "کاربران و نقش‌ها در M1؛ تنظیمات کاتالوگ، مراحل و چک‌لیست‌ها در مراحل مربوط اضافه می‌شوند." },
  serials: { title: "ثبت سریال قطعات", milestone: "M5", description: "اسکن سریال با Enter، اعتبارسنجی لحظه‌ای و کنترل نصب فعال در دستگاه دیگر." },
  checklists: { title: "چک‌لیست‌های تولید", milestone: "M7", description: "فرم‌های الکترونیکی نسخه‌دار با شرط کاربرد آیتم و چاپ فارسی A4." },
};
export function generateStaticParams() { return Object.keys(sections).map(section => ({ section })); }
export default async function Section({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const data = sections[section];
  if (!data) notFound();
  return <div className="space-y-7"><div><p className="eyebrow mb-2">فضای کاری / {data.title}</p><h1 className="text-3xl font-bold">{data.title}</h1><p className="mt-3 text-sm leading-7 text-muted-foreground">{data.description}</p></div><section className="panel flex min-h-90 flex-col items-center justify-center p-8 text-center"><span className="mb-5 rounded-2xl bg-muted p-5 text-primary"><Construction size={36}/></span><h2 className="text-xl font-bold">زیرساخت آماده، قابلیت در مرحله بعد</h2><p className="mt-3 max-w-md text-sm leading-8 text-muted-foreground">این بخش در مرحله <span dir="ltr" className="latin">{data.milestone}</span> فعال می‌شود. در M0 می‌توانید پوسته و نمونه شناسنامه را مرور کنید.</p><Button asChild className="mt-6"><Link href="/units/demo"><Server size={18}/>شناسنامه نمونه<ArrowUpLeft size={17}/></Link></Button></section></div>;
}
