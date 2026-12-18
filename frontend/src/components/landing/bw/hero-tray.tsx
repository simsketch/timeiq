"use client";

import { useEffect, useRef, useState } from "react";

// Hero render. With motion allowed, a small clay clip (64 KB desktop, 42 KB phone) fills the empty tray after the page
// has loaded, holds the filled tray for a few seconds, then plays again; it pauses while offscreen or in a background tab.
// It ends on the same frame as the still, so reduced motion and any failure (iOS Low Power Mode blocks autoplay) just
// show the still.
const HOLD_MS = 4000;

function useLoopAfterLoad(media: string, src: string, poster: string) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v || !matchMedia(`${media} and (prefers-reduced-motion: no-preference)`).matches) return;
    let visible = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canPlay = () => visible && !document.hidden;
    const play = () => {
      // AbortError just means a pause (offscreen, hidden tab) beat the play; anything else (Low Power Mode) shows the still.
      if (canPlay()) v.play().catch((e: DOMException) => e.name !== "AbortError" && setFailed(true));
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
      v.poster = poster; // set here, not in markup, so the big still never competes with the copy for first paint
      v.src = src;
      v.load(); // iOS Safari won't start a preload="none" video from play() alone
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
  }, [media, src, poster]);

  return { ref, failed, onError: () => setFailed(true) };
}

export function HeroTray() {
  const { ref, failed, onError } = useLoopAfterLoad("(min-width: 1024px)", "/bw/hero-fill.mp4", "/bw/hero-tray-empty.webp");

  // Below 1280px the tray shrinks and slides right so it clears the copy.
  const cls = "pointer-events-none absolute right-0 top-[15%] hidden h-[70%] w-auto max-w-none translate-x-[8%] [mask-image:linear-gradient(transparent,#000_18%,#000_82%,transparent)] xl:top-0 xl:h-full xl:translate-x-[5%] xl:[mask-image:none]";
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative render behind the copy */}
      <img src="/bw/hero-tray.webp" alt="" width={1920} height={1080} loading="lazy" className={`${cls} ${failed ? "lg:block" : "lg:motion-reduce:block"}`} />
      {!failed && (
        <video
          ref={ref}
          aria-hidden
          muted
          playsInline
          preload="none"
          width={1920}
          height={1080}
          onError={onError}
          className={`${cls} lg:motion-safe:block`}
        />
      )}
    </>
  );
}

/** Phone and tablet: the tray below the copy, its edges feathered into the section grey. The 7 KB empty-tray still is
 *  in the first HTML (it can be the page's largest paint), and the clip plays over it once the page has loaded. */
export function HeroTrayPhone() {
  const { ref, failed, onError } = useLoopAfterLoad("(max-width: 1023px)", "/bw/hero-fill-phone.mp4", "/bw/hero-tray-phone-empty.webp");
  return (
    <div aria-hidden className="bw-feather relative mx-auto w-full max-w-[460px] lg:hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative render below the copy */}
      <img src="/bw/hero-tray-phone-empty.webp" alt="" width={888} height={720} fetchPriority="high" className={`w-full ${failed ? "hidden" : "block motion-reduce:hidden"}`} />
      {/* eslint-disable-next-line @next/next/no-img-element -- the filled tray for reduced motion or a failed clip */}
      <img src="/bw/hero-tray-phone.webp" alt="" width={888} height={720} loading="lazy" className={`w-full ${failed ? "block" : "hidden motion-reduce:block"}`} />
      {!failed && (
        <video ref={ref} muted playsInline preload="none" width={888} height={720} onError={onError} className="absolute inset-0 h-full w-full motion-reduce:hidden" />
      )}
    </div>
  );
}
