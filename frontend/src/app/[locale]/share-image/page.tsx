"use client";

import { useEffect, useRef } from "react";
import { type AvailabilityImageTheme, type AvailabilitySummary, drawImage } from "@/lib/availability-share";

type Job = { summary: AvailabilitySummary; zones: string[]; bookingUrl: string; theme: AvailabilityImageTheme };
type NativeWindow = Window & { __TIQ_SHARE?: Job; ReactNativeWebView?: { postMessage(data: string): void } };

/** For the iPhone app: it injects its availability, this draws the same image as the website and posts back a PNG. Nothing is fetched or stored. */
export default function ShareImage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const w = window as NativeWindow;
    const job = w.__TIQ_SHARE;
    if (!job || !canvas.current || !w.ReactNativeWebView) return;
    try {
      drawImage(canvas.current, job.summary, job.zones, job.bookingUrl, job.theme);
      w.ReactNativeWebView.postMessage(canvas.current.toDataURL("image/png"));
    } catch (e) {
      w.ReactNativeWebView.postMessage(`error:${e instanceof Error ? e.message : "draw failed"}`);
    }
  }, []);
  return <canvas ref={canvas} />;
}
