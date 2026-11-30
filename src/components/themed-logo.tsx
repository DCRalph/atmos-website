import Image from "next/image";

import { cn } from "~/lib/utils";

/**
 * The Atmos wordmark for themed surfaces: black on light, white on dark.
 * The one place a `dark:` class is allowed, since it swaps an asset.
 * The public site keeps its own white logo.
 */
export function ThemedLogo({
  className,
  priority,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <>
      <Image
        src="/logo/atmos-black.png"
        alt=""
        width={5001}
        height={1120}
        priority={priority}
        className={cn("dark:hidden", className)}
      />
      <Image
        src="/logo/atmos-white.png"
        alt=""
        width={5001}
        height={1120}
        priority={priority}
        className={cn("hidden dark:block", className)}
      />
    </>
  );
}
