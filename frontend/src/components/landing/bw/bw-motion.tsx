"use client";

import { useEffect } from "react";

/** Marks each [data-reveal] figure as it scrolls in, so its blocks drop on the spring.
 * Figures already on screen at load are shown at once: nothing visible ever hides.
 * Each figure handles its own taps (bw-figures.tsx). */
export function BwMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".bw");
    if (!root || !("IntersectionObserver" in window)) return;
    const figures = [...root.querySelectorAll<HTMLElement>("[data-reveal]")];
    for (const f of figures) if (f.getBoundingClientRect().top < window.innerHeight) f.setAttribute("data-in", "");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.setAttribute("data-in", "");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    for (const f of figures) if (!f.hasAttribute("data-in")) io.observe(f);
    root.setAttribute("data-motion", "");
    return () => io.disconnect();
  }, []);
  return null;
}
