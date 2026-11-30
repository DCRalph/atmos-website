"use client";

import { ChevronRight, Palette, User as UserIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { StatusBadge } from "~/components/ui/status-badge";

export default function DashboardPage() {
  const { data: me } = api.user.me.useQuery();
  const isArtist = me?.effectivePermissions.includes("ARTIST") ?? false;
  const firstName = me?.name.split(" ")[0];

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-6 pb-10">
      <h1 className="text-[28px] leading-tight font-bold tracking-tight">
        {firstName ? `Kia ora, ${firstName}` : "Dashboard"}
      </h1>

      {isArtist && (
        <section className="mt-6">
          <h2 className="text-muted-foreground mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
            Artist
            <StatusBadge tone="info">Beta</StatusBadge>
          </h2>
          <ul className="bg-card bg-sheen shadow-glass-panel divide-y overflow-hidden rounded-lg border">
            <DashRow
              href="/dashboard/profile"
              icon={UserIcon}
              title="Your page"
              sub="Edit it on the page itself"
            />
            <DashRow href="/dashboard/themes" icon={Palette} title="Themes" />
          </ul>
        </section>
      )}

      <Button variant="outline" className="mt-6 h-11 w-full" asChild>
        <Link href="/dashboard/account">
          <UserIcon className="size-4" />
          Account settings
        </Link>
      </Button>
    </main>
  );
}

/** One row of a dashboard list: a leading icon tile, a label, a chevron. */
function DashRow({
  href,
  icon: Icon,
  title,
  sub,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  sub?: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="hover:bg-accent focus-visible:bg-accent flex min-h-15 items-center gap-3 px-3.5 py-2.5 outline-none"
      >
        <span className="bg-muted bg-sheen shadow-glass-sm flex aspect-square size-9 shrink-0 items-center justify-center rounded-lg">
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          {sub && (
            <span className="text-muted-foreground block text-[13px]">
              {sub}
            </span>
          )}
        </span>
        <ChevronRight
          className="text-muted-foreground size-4 shrink-0"
          aria-hidden
        />
      </Link>
    </li>
  );
}
