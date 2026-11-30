"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { adminNavigationGroups } from "~/components/admin/admin-navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "~/components/ui/breadcrumb";
import { Separator } from "~/components/ui/separator";
import { SidebarTrigger } from "~/components/ui/sidebar";
import { UserMenu } from "~/components/user-menu";

type Crumb = { href: string; label: string };

/** Labels for admin sections, from the same config as the sidebar and search. */
const SECTION_LABELS = new Map<string, string>([
  ["/admin", "Admin"],
  ...adminNavigationGroups
    .flatMap((group) => group.items)
    .filter((item) => item.url !== "/admin")
    .map((item) => [item.url, item.title] as const),
]);

function titleize(segment: string) {
  const words = segment.replace(/[-_]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The trail to the current page's parent (style guide 05, "say it once"):
 * the page's own name lives in its AdminSection h1, so the trail stops one
 * level up. `/admin/gigs/abc` gives Admin › Gigs; `/admin` gives nothing.
 */
export function parentCrumbs(pathname: string): Crumb[] {
  const parts = pathname.split(/[?#]/)[0]!.split("/").filter(Boolean);
  const crumbs: Crumb[] = [];
  for (let i = 1; i < parts.length; i++) {
    const href = `/${parts.slice(0, i).join("/")}`;
    crumbs.push({
      href,
      label: SECTION_LABELS.get(href) ?? titleize(parts[i - 1]!),
    });
  }
  return crumbs;
}

/**
 * The admin's sticky, frosted header: sidebar toggle, the trail to the
 * parent (just a back link on a phone), extra actions and the user menu.
 */
export function DashboardHeader({
  actions,
}: {
  /** Controls placed before the user menu. */
  actions?: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/admin";
  const crumbs = parentCrumbs(pathname);
  const parent = crumbs.at(-1);

  return (
    <nav className="frost-bar sticky top-0 z-50 h-14 w-full border-b lg:h-16">
      <div className="flex h-14 w-full items-center justify-between gap-2 px-2 sm:gap-4 sm:px-4 lg:h-16 lg:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <SidebarTrigger size="icon" className="shrink-0" />
          {parent && (
            <>
              <Separator
                orientation="vertical"
                className="hidden h-6! shrink-0 sm:block"
              />
              <Link
                href={parent.href}
                className="text-muted-foreground hover:text-foreground inline-flex min-w-0 items-center gap-1 text-sm font-medium sm:hidden"
              >
                <ChevronLeft className="size-4 shrink-0" />
                <span className="truncate">{parent.label}</span>
              </Link>
              <Breadcrumb className="hidden min-w-0 sm:block">
                <BreadcrumbList className="flex-nowrap text-sm font-medium">
                  {crumbs.map((crumb, idx) => (
                    <span key={crumb.href} className="contents">
                      {idx > 0 && <BreadcrumbSeparator className="shrink-0" />}
                      <BreadcrumbItem className="min-w-0">
                        <BreadcrumbLink asChild>
                          <Link href={crumb.href} className="truncate">
                            {crumb.label}
                          </Link>
                        </BreadcrumbLink>
                      </BreadcrumbItem>
                    </span>
                  ))}
                </BreadcrumbList>
              </Breadcrumb>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-4">
          {actions}
          <UserMenu surface="admin" detailed />
        </div>
      </div>
    </nav>
  );
}
