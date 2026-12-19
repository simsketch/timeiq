"use client";

import { useEffect } from "react";

/** Marks each [data-reveal] figure as it scrolls in, so its blocks drop on the spring.
 * Figures already on screen at load are shown at once: nothing visible ever hides. */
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
    // Play: tap a block to bounce it, tap anywhere else in a figure to drop all its blocks again.
    const onClick = (ev: MouseEvent) => {
      const el = ev.target as HTMLElement;
      const fig = el.closest<HTMLElement>("[data-reveal]");
      if (!fig || el.closest("a, button, input, textarea")) return;
      const block = el.closest<HTMLElement>("[data-drop]");
      const blocks = block ? [block] : [...fig.querySelectorAll<HTMLElement>("[data-drop]")];
      for (const b of blocks) {
        b.style.animation = "none";
        void b.offsetWidth; // restart the keyframes
        b.style.animation = "";
        b.style.animationDelay = block ? "0ms" : "";
      }
    };
    root.addEventListener("click", onClick);
    root.setAttribute("data-motion", "");
    return () => { io.disconnect(); root.removeEventListener("click", onClick); };
  }, []);
  return null;
}
