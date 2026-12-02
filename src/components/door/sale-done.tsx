"use client";

import { useEffect, useState } from "react";

/** How long the answer stays up before the door goes back to scanning. */
const SECONDS = 3;

/**
 * Sold and in, full screen in the door's green.
 *
 * The same shape as a scan's answer, because it is the same moment: somebody
 * is walking in. It goes back to the scanner by itself after a few seconds,
 * so the phone is never parked on a screen the next person in the queue has
 * to wait for somebody to clear.
 */
export function SaleDone({
  heading,
  detail,
  onNext,
}: {
  heading: string;
  detail: string;
  onNext: () => void;
}) {
  const [left, setLeft] = useState(SECONDS);

  useEffect(() => {
    if (left === 0) {
      onNext();
      return;
    }
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left, onNext]);

  return (
    <div
      role="alert"
      className="bg-success fixed inset-0 z-50 flex flex-col px-4 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)] text-black"
    >
      <div className="flex flex-1 flex-col justify-center gap-3 text-center">
        <p className="t-heading text-[44px] leading-[46px]">{heading}</p>
        <p className="t-label text-[12px] leading-[18px]">{detail}</p>
      </div>
      <button
        type="button"
        onClick={onNext}
        className="t-label h-14 w-full rounded-full bg-black text-[13px] text-white"
      >
        Next
      </button>
      <p className="t-label mt-3 text-center text-[10px] text-black/60">
        Back to scan in {left}
      </p>
    </div>
  );
}
