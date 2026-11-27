"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorConstructor = new () => Detector;
export function CameraScanner({ onScan, onClose }: { onScan: (serial: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal(); let active = true, stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { active = false; if (timer) clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); };
    const run = async () => {
      const Constructor = (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
      if (!Constructor) { setError("خواندن بارکد با دوربین در این مرورگر پشتیبانی نمی‌شود. از مرورگر سازگار، اسکنر USB یا ورود دستی استفاده کنید."); return; }
      if (!navigator.mediaDevices?.getUserMedia) { setError("دوربین در دسترس نیست؛ اتصال امن و مجوز دوربین مرورگر را بررسی کنید."); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (!active) { stream.getTracks().forEach(track => track.stop()); return; }
        const element = video.current!; element.srcObject = stream; await element.play(); const detector = new Constructor();
        const tick = async () => { if (!active) return; try { const codes = await detector.detect(element); if (!active) return; if (codes[0]?.rawValue) { stop(); onScan(codes[0].rawValue); return; } } catch {} if (active) timer = setTimeout(tick, 250); };
        void tick();
      } catch { if (active) setError("دسترسی به دوربین ممکن نشد؛ مجوز دوربین و اتصال امن مرورگر را بررسی کنید."); stop(); }
    };
    void run(); return stop;
  }, [onScan]);
  return <dialog ref={dialog} onCancel={onClose} aria-label="اسکن سریال با دوربین" className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-lg space-y-4 rounded-2xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-slate-950/50"><h2 className="font-bold">اسکن سریال با دوربین</h2><p className="text-sm leading-7">بارکد یا QR قطعه را روبه‌روی دوربین بگیرید. پس از خواندن یک سریال، دوربین بسته می‌شود.</p>{error ? <p role="alert" className="text-sm leading-8 text-danger">{error}</p> : <video ref={video} muted playsInline className="aspect-video w-full rounded-xl bg-black"/>}<Button type="button" variant="outline" onClick={onClose}>بستن دوربین</Button></dialog>;
}
