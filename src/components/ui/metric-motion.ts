import type { PointerEvent } from "react";

export const metricMotion = {
  onPointerMove({ currentTarget: card, pointerType, clientX, clientY }: PointerEvent<HTMLElement>) {
    if (pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = card.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width;
    const y = (clientY - rect.top) / rect.height;
    card.style.setProperty("--metric-light", `${x * 100}% ${y * 100}%`);
    card.style.setProperty("--metric-offset", `${(0.5 - x) * 5}px ${10 - y * 4}px`);
  },
  onPointerLeave({ currentTarget: card }: PointerEvent<HTMLElement>) {
    card.style.removeProperty("--metric-light");
    card.style.removeProperty("--metric-offset");
  },
};
