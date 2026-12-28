"use client";

import { Info } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function ChecklistHelp({ label, text }: { label: string; text: string }) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      if (!anchor.current || !popup.current) return;
      const bounds = anchor.current.getBoundingClientRect();
      if (!bounds.width || bounds.bottom < 0 || bounds.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      const { offsetWidth, offsetHeight } = popup.current;
      const left = Math.max(8, Math.min(bounds.right - offsetWidth, window.innerWidth - offsetWidth - 8));
      const top = bounds.bottom + offsetHeight + 14 <= window.innerHeight
        ? bounds.bottom + 6
        : Math.max(8, bounds.top - offsetHeight - 6);
      Object.assign(popup.current.style, { left: left + "px", top: top + "px" });
    }
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.addEventListener("keydown", dismiss);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("keydown", dismiss);
    };
  }, [open, text]);

  return <>
    <span ref={anchor} tabIndex={0} role="img" aria-label={"راهنمای " + label} aria-describedby={open ? id : undefined}
      onMouseEnter={() => setOpen(true)} onMouseLeave={event => {
        if (document.activeElement !== event.currentTarget) setOpen(false);
      }}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      className="grid size-8 shrink-0 place-items-center rounded-lg text-primary hover:bg-muted">
      <Info size={16} aria-hidden/>
    </span>
    {open && createPortal(
      <span ref={popup} id={id} role="tooltip" dir="rtl"
        className="pointer-events-none fixed z-[100] w-max max-w-[min(24rem,calc(100vw-16px))] whitespace-pre-line break-words rounded-lg border border-border bg-card px-3 py-2 text-xs leading-6 text-foreground shadow-md">
        {text}
      </span>, document.body
    )}
  </>;
}
