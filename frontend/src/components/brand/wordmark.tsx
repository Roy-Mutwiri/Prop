/** Aurum Funded wordmark — gold "Au" signet + "Aurum Funded" (Fraunces display). */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span className="grid h-7 w-7 place-items-center rounded bg-gold font-display text-[15px] font-semibold text-bg">
        Au
      </span>
      <span className="font-display text-[19px] font-semibold tracking-tight text-text">
        Aurum <span className="text-gold">Funded</span>
      </span>
    </span>
  );
}
