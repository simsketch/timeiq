"use client";

import { useEffect, useRef, useState } from "react";

// Clay clips (hero and feature sections). With motion allowed, a clip loads once the page has loaded and it is near the
// screen, then loops; it starts on the same frame as its still, which sits underneath. It pauses while offscreen or in a
// background tab. Reduced motion and any failure (iOS Low Power Mode blocks autoplay) show the still.
function useLoopAfterLoad(media: string, src: string) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v || !matchMedia(`${media} and (prefers-reduced-motion: no-preference)`).matches) return;
    let ready = false;
    let visible = false;
    const update = () => {
      if (!ready) return;
      if (!v.src) {
        if (!visible || document.hidden) return; // offscreen clips don't download until they come near
        v.loop = true;
        v.src = src;
        v.load(); // iOS Safari won't start a preload="none" video from play() alone
      }
      if (!visible || document.hidden) v.pause();
      // AbortError just means a pause (offscreen, hidden tab) beat the play; anything else (Low Power Mode) shows the still.
      else if (v.paused) v.play().catch((e: DOMException) => e.name !== "AbortError" && setFailed(true));
    };
    const start = () => {
      ready = true;
      update();
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      update();
    }, { rootMargin: "200px" });
    io.observe(v);
    document.addEventListener("visibilitychange", update);
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      document.removeEventListener("visibilitychange", update);
      io.disconnect();
    };
  }, [media, src]);

  // The still always sits underneath and the clip fades in over it once frames are playing: no hard swap, so the small
  // tone difference between how browsers paint video and images never shows as a jump.
  const [playing, setPlaying] = useState(false);
  return { ref, failed, onError: () => setFailed(true), onPlaying: () => setPlaying(true), fade: `transition-opacity duration-700 ${playing ? "opacity-100" : "opacity-0"}` };
}

export function HeroTray() {
  const { ref, failed, onError, onPlaying, fade } = useLoopAfterLoad("(min-width: 1024px)", "/bw/hero-fill.mp4");

  // Below 1280px the tray shrinks and slides right so it clears the copy.
  const cls = "pointer-events-none absolute right-0 top-[15%] hidden h-[70%] w-auto max-w-none translate-x-[8%] [mask-image:linear-gradient(transparent,#000_18%,#000_82%,transparent)] xl:top-0 xl:h-full xl:translate-x-[5%] xl:[mask-image:none]";
  return (
    <>
      {/* Eager on desktop so the hero never paints an empty tray first; the media source keeps phones from downloading it. */}
      <picture>
        <source media="(min-width: 1024px)" srcSet="/bw/hero-tray.webp" />
        {/* eslint-disable-next-line @next/next/no-img-element -- decorative render behind the copy */}
        <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="" width={1920} height={1080} className={`${cls} lg:block`} />
      </picture>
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
          onPlaying={onPlaying}
          className={`${cls} ${fade} lg:motion-safe:block`}
        />
      )}
    </>
  );
}

/** Phone and tablet: the tray below the copy, its edges feathered into the section grey. The 16 KB filled-tray still is
 *  in the first HTML (it can be the page's largest paint), and the clip plays over it once the page has loaded. */
export function HeroTrayPhone() {
  const { ref, failed, onError, onPlaying, fade } = useLoopAfterLoad("(max-width: 1023px)", "/bw/hero-fill-phone.mp4");
  return (
    <div aria-hidden className="bw-feather relative mx-auto w-full max-w-[460px] lg:hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative render below the copy; the clip starts on this exact frame */}
      <img src="/bw/hero-tray-phone.webp" alt="" width={888} height={824} fetchPriority="high" className="block w-full" />
      {!failed && (
        <video ref={ref} muted playsInline preload="none" width={888} height={824} onError={onError} onPlaying={onPlaying} className={`absolute inset-0 h-full w-full motion-reduce:hidden ${fade}`} />
      )}
    </div>
  );
}

/** A small clay clip under a feature's copy. Nothing downloads until it scrolls near; the still is its first frame. */
export function FeatureClip({ name }: { name: string }) {
  const { ref, failed, onError, onPlaying, fade } = useLoopAfterLoad("all", `/bw/${name}.mp4`);
  return (
    <div aria-hidden className="relative aspect-video w-full max-w-[26rem] overflow-hidden rounded-[18px] bg-[#f1f1f0]">
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative still, the clip's first frame */}
      <img src={`/bw/${name}.webp`} alt="" width={960} height={540} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      {!failed && (
        <video ref={ref} muted playsInline preload="none" width={960} height={540} onError={onError} onPlaying={onPlaying} className={`absolute inset-0 h-full w-full object-cover motion-reduce:hidden ${fade}`} />
      )}
    </div>
  );
}
