"use client";

import { useEffect, useRef } from "react";

export function Fabric() {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const grid = layer.current!;
    const observer = new ResizeObserver(() => {
      const cols = Math.ceil(grid.clientWidth / 40);
      const rows = Math.ceil(grid.clientHeight / 40);
      grid.replaceChildren();
      if (!cols || !rows) return;

      // Swap with a free cell at the invisible point of each pulse.
      const free = Array.from({ length: cols * rows }, (_, i) => i);
      const count = Math.ceil(free.length / 14);
      for (let i = 0; i < count; i++) {
        const cell = document.createElement("span");
        let index = free.pop()!;
        const relocate = () => {
          if (free.length) {
            const next = Math.floor(Math.random() * free.length);
            [index, free[next]] = [free[next], index];
          }
          cell.style.left = (index % cols) * 40 + "px";
          cell.style.top = Math.floor(index / cols) * 40 + "px";
        };
        relocate();
        const duration = 1.8 + Math.random() * 1.6;
        cell.style.animationDuration = duration + "s";
        cell.style.animationDelay = -Math.random() * duration + "s";
        cell.addEventListener("animationiteration", relocate);
        grid.append(cell);
      }
    });
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  return <div ref={layer} className="atlas-fabric" aria-hidden="true" />;
}
