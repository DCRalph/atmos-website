import type { LucideIcon } from "lucide-react";
import {
  ChartColumn,
  Globe,
  LayoutDashboard,
  ScanLine,
  Settings2,
  UserRound,
} from "lucide-react";

/** The surface the menu is shown on; its own link gets a check. */
export type UserMenuSurface = "site" | "dashboard" | "analytics" | "admin";

export type UserMenuUser = {
  effectivePermissions: readonly string[];
  canViewEvents: boolean;
  canScan: boolean;
};

export type UserMenuLink = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Surfaces come first, then the account group. */
  group: "surfaces" | "account";
  /** Set when this link is one of the surfaces. */
  surface?: UserMenuSurface;
};

/**
 * The one list behind every user menu (style guide 07): the admin and
 * dashboard dropdown and the site's full-screen account menu render it, each
 * in its own style, so order, labels and gating never drift apart.
 */
export function userMenuLinks(user: UserMenuUser): UserMenuLink[] {
  const isAdmin = user.effectivePermissions.includes("ADMIN");
  const links: (UserMenuLink | false)[] = [
    { label: "Website", href: "/", icon: Globe, group: "surfaces", surface: "site" },
    {
      label: "Dashboard",
      href: "/dashboard",
      icon: LayoutDashboard,
      group: "surfaces",
      surface: "dashboard",
    },
    user.canViewEvents && {
      label: "Event analytics",
      href: "/organiser/events",
      icon: ChartColumn,
      group: "surfaces",
      surface: "analytics",
    },
    user.canScan && {
      label: "Door scanner",
      href: "/door",
      icon: ScanLine,
      group: "surfaces",
    },
    isAdmin && {
      label: "Admin",
      href: "/admin",
      icon: Settings2,
      group: "surfaces",
      surface: "admin",
    },
    {
      label: "Account settings",
      href: "/dashboard/account",
      icon: UserRound,
      group: "account",
    },
  ];
  return links.filter((link) => link !== false);
}

/** The role chip beside the name: the highest role the user holds. */
export function userMenuRole(user: UserMenuUser): string | null {
  const p = user.effectivePermissions;
  if (p.includes("SUPERADMIN")) return "Superadmin";
  if (p.includes("ADMIN")) return "Admin";
  if (p.includes("EVENT_ORGANISER")) return "Organiser";
  if (p.includes("ARTIST")) return "Artist";
  return null;
}
