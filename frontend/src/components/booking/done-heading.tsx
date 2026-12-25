"use client";

const focus = (el: HTMLElement | null) => el?.focus();

/** Heading of a view that replaces the form after a guest acts: it takes the focus the pressed button lost, so screen readers say what happened. */
export function DoneHeading({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <h1 ref={focus} tabIndex={-1} className={`outline-none ${className}`}>{children}</h1>;
}
