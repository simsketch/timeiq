/** Holds Clerk's form's place while its script loads, so the card never sits empty. */
export function AuthFormSkeleton() {
  return (
    <div aria-hidden className="animate-pulse space-y-3 pt-2">
      <div className="grid grid-cols-2 gap-2"><div className="h-10 rounded-xl bg-black/[0.07]" /><div className="h-10 rounded-xl bg-black/[0.07]" /></div>
      <div className="mx-auto h-3 w-8 rounded bg-black/[0.05]" />
      <div className="h-11 rounded-xl bg-black/[0.07]" />
      <div className="h-11 rounded-xl bg-[#141414]/70" />
    </div>
  );
}
