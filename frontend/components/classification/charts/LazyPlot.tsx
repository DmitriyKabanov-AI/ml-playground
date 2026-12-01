"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The chart card is always present in the page layout. To keep the initial
 * render responsive, ECharts (and expensive option construction) is mounted
 * only shortly before the card enters the viewport. There is deliberately no
 * expand/collapse control: every chart remains part of the original report.
 */
export function LazyPlot({
  render,
  label = "график",
  height = 300,
}: {
  render: () => ReactNode;
  label?: string;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || visible) return;

    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { root: null, rootMargin: "500px 0px", threshold: 0 },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div ref={ref} className="mt-3 min-w-0" aria-label={label}>
      {visible ? (
        render()
      ) : (
        <div
          className="flex items-center justify-center rounded-lg bg-slate-500/[0.025] text-xs text-slate-500"
          style={{ height }}
          aria-label={`${label}: график будет построен при прокрутке`}
        >
          График подготовится при приближении к экрану
        </div>
      )}
    </div>
  );
}
