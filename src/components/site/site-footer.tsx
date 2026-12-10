import Link from "next/link";
import {
  FaInstagram,
  FaSoundcloud,
  FaSpotify,
  FaTiktok,
  FaYoutube,
} from "react-icons/fa6";
import { SOCIALS } from "~/lib/site-constants";
import { AtmosLogo, buttonVariants } from "./ui";

const footerSocials = [
  { ...SOCIALS.instagram, Icon: FaInstagram },
  { ...SOCIALS.tiktok, Icon: FaTiktok },
  { ...SOCIALS.youtube, Icon: FaYoutube },
  { ...SOCIALS.soundcloud, Icon: FaSoundcloud },
  { ...SOCIALS.spotify, Icon: FaSpotify },
];

/**
 * Centered brand, socials, legal links, and login on the copyright line, with the oversized logo
 * watermarked behind them and cropped by the bottom edge. Always the brand's
 * own colours (`site-brand`), even at the foot of a themed artist page.
 */
export function SiteFooter() {
  return (
    <footer className="site-brand relative isolate overflow-hidden border-t border-white/10 bg-black text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-5 -bottom-[10vw] -z-10 opacity-[0.07] select-none md:inset-x-10"
      >
        <AtmosLogo className="w-full" />
      </div>
      <div className="flex flex-col items-center px-5 pt-9 pb-7 text-center md:px-10 md:pt-12 md:pb-9">
        <AtmosLogo className="w-48 md:w-56" />
        <div className="mt-6 mb-5 flex justify-center gap-1">
          {footerSocials.map(({ label, href, Icon }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
              className="flex size-11 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white"
            >
              <Icon className="size-[18px]" />
            </a>
          ))}
        </div>
        <Link
          href="/artists"
          className={buttonVariants({ size: "sm", variant: "outline" })}
        >
          Talent we&apos;ve worked with
        </Link>
        <nav aria-label="Footer" className="mt-5">
          <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12px] text-white/65">
            {[
              { label: "Events", href: "/events" },
              { label: "Terms", href: "/legal/terms" },
              { label: "Privacy", href: "/legal/privacy" },
            ].map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-white"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p className="mt-2.5 text-[11px] text-white/60 md:text-[12px]">
          © {new Date().getFullYear()} ATMOS. All rights reserved.{" "}
          <Link
            href="/login"
            className="underline underline-offset-2 hover:text-white"
          >
            Login
          </Link>
        </p>
      </div>
    </footer>
  );
}
