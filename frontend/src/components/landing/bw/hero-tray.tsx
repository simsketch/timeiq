"use client";

import { useEffect, useRef, useState } from "react";

// Desktop hero render. With motion allowed, a 64 KB clay clip fills the empty tray once after the page has loaded;
// it ends on the same frame as the still, so reduced motion and any failure just show the still.
export function HeroTray() {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v || !matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)").matches) return;
    const start = () => {
      v.src = "/bw/hero-fill.mp4";
      v.play().catch(() => setFailed(true));
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => window.removeEventListener("load", start);
  }, []);

  const cls = "pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto max-w-none";
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative render behind the copy */}
      <img src="/bw/hero-tray.webp" alt="" width={1344} height={756} fetchPriority="low" className={`${cls} ${failed ? "lg:block" : "lg:motion-reduce:block"}`} />
      {!failed && (
        <video
          ref={ref}
          aria-hidden
          muted
          playsInline
          preload="none"
          poster="/bw/hero-tray-empty.webp"
          width={1344}
          height={756}
          onError={() => setFailed(true)}
          className={`${cls} lg:motion-safe:block`}
        />
      )}
    </>
  );
}
