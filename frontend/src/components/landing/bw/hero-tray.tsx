"use client";

import { useEffect, useRef, useState } from "react";

// Hero render. With motion allowed, a small clay clip plays after the page has loaded: the blocks drop into the empty
// tray, the full tray holds, then the same footage runs backwards to empty, so it loops without a jump. It pauses while
// offscreen or in a background tab. Reduced motion and any failure (iOS Low Power Mode blocks autoplay) show the still.
function useLoopAfterLoad(media: string, src: string, poster: string) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v || !matchMedia(`${media} and (prefers-reduced-motion: no-preference)`).matches) return;
    let visible = true;
    const update = () => {
      if (!v.src) return;
      if (!visible || document.hidden) v.pause();
      // AbortError just means a pause (offscreen, hidden tab) beat the play; anything else (Low Power Mode) shows the still.
      else if (v.paused) v.play().catch((e: DOMException) => e.name !== "AbortError" && setFailed(true));
    };
    const start = () => {
      v.poster = poster; // set here, not in markup, so the big still never competes with the copy for first paint
      v.loop = true;
      v.src = src;
      v.load(); // iOS Safari won't start a preload="none" video from play() alone
      update();
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      update();
    });
    io.observe(v);
    document.addEventListener("visibilitychange", update);
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      document.removeEventListener("visibilitychange", update);
      io.disconnect();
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
      <img src="/bw/hero-tray-phone-empty.webp" alt="" width={888} height={824} fetchPriority="high" className={`w-full ${failed ? "hidden" : "block motion-reduce:hidden"}`} />
      {/* eslint-disable-next-line @next/next/no-img-element -- the filled tray for reduced motion or a failed clip */}
      <img src="/bw/hero-tray-phone.webp" alt="" width={888} height={824} loading="lazy" className={`w-full ${failed ? "block" : "hidden motion-reduce:block"}`} />
      {!failed && (
        <video ref={ref} muted playsInline preload="none" width={888} height={824} onError={onError} className="absolute inset-0 h-full w-full motion-reduce:hidden" />
      )}
    </div>
  );
}
