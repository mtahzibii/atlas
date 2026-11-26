"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main id="main" className="p-10"><section role="alert" className="panel p-8"><h1 className="text-xl font-bold">نمایش صفحه با مشکل روبه‌رو شد</h1><p className="my-4 leading-8 text-muted-foreground">دوباره تلاش کنید. اگر مشکل ادامه داشت، با مسئول سامانه تماس بگیرید.</p><Button onClick={reset}>تلاش دوباره</Button></section></main>; }
