"use client";

import { useEffect, useRef, useState } from "react";

// Desktop hero render. With motion allowed, a 64 KB clay clip fills the empty tray after the page has loaded, holds the
// filled tray for a few seconds, then plays again; it pauses while offscreen or in a background tab. It ends on the same
// frame as the still, so reduced motion and any failure just show the still.
const HOLD_MS = 4000;

export function HeroTray() {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v || !matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)").matches) return;
    let visible = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canPlay = () => visible && !document.hidden;
    const play = () => {
      if (canPlay()) v.play().catch(() => setFailed(true));
    };
    const replay = () => {
      timer = setTimeout(() => {
        v.currentTime = 0;
        play();
      }, HOLD_MS);
    };
    const update = () => {
      if (!v.src) return;
      if (!canPlay()) v.pause();
      else if (v.paused && !v.ended) play();
      else if (v.ended && !timer) replay(); // came back during the hold
    };
    const start = () => {
      v.src = "/bw/hero-fill.mp4";
      play();
    };
    const onEnded = () => {
      timer = undefined;
      if (canPlay()) replay();
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (!visible) {
        clearTimeout(timer);
        timer = undefined;
      }
      update();
    });
    io.observe(v);
    v.addEventListener("ended", onEnded);
    document.addEventListener("visibilitychange", update);
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      v.removeEventListener("ended", onEnded);
      document.removeEventListener("visibilitychange", update);
      io.disconnect();
      clearTimeout(timer);
    };
  }, []);

  // Below 1280px the tray shrinks and slides right so it clears the copy.
  const cls = "pointer-events-none absolute right-0 top-[15%] hidden h-[70%] w-auto max-w-none translate-x-[8%] [mask-image:linear-gradient(transparent,#000_18%,#000_82%,transparent)] xl:top-0 xl:h-full xl:translate-x-[5%] xl:[mask-image:none]";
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
