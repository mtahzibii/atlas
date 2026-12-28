import { Fabric } from "@/components/ui/fabric";
import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: { default: "HPDS Atlas | مدیریت تولید", template: "%s | HPDS Atlas" }, description: "سامانه مدیریت فرآیند تولید HPDS" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="fa" dir="rtl"><body><a className="skip-link" href="#main">پرش به محتوای اصلی</a>{children}<Fabric /></body></html>; }
