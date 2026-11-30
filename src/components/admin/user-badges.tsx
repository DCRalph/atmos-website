"use client";

import { Badge } from "~/components/ui/badge";
import { StatusBadge, type StatusTone } from "~/components/ui/status-badge";

/**
 * How a user is described in the admin: the same badge and the same wording on
 * the users list and on a single user's page, which previously kept two copies
 * of this that had already drifted.
 */

/** Providers configured in `src/server/auth.ts`, plus the password path. */
const LOGIN_METHOD_LABELS: Record<
  string,
  { label: string; variant: "default" | "secondary" | "outline" }
> = {
  email: { label: "Email", variant: "default" },
  google: { label: "Google", variant: "secondary" },
  wmgx: { label: "WMGX", variant: "secondary" },
};

export function LoginMethodBadge({ method }: { method: string | null }) {
  if (!method) return null;

  const config = LOGIN_METHOD_LABELS[method.toLowerCase()] ?? {
    label: method,
    variant: "outline" as const,
  };

  return (
    <Badge variant={config.variant} className="text-xs">
      {config.label}
    </Badge>
  );
}

export type PermissionName =
  "SUPERADMIN" | "ADMIN" | "EVENT_ORGANISER" | "ARTIST";

/** Listed most powerful first, which is also the order badges are shown in. */
export const PERMISSIONS: {
  name: PermissionName;
  label: string;
  description: string;
  tone: StatusTone;
}[] = [
  {
    name: "SUPERADMIN",
    label: "Superadmin",
    description:
      "Admin, plus managing other admins: their permissions, passwords, sign-in methods, and sessions.",
    tone: "danger",
  },
  {
    name: "ADMIN",
    label: "Admin",
    description: "Full application administration rights.",
    tone: "danger",
  },
  {
    name: "EVENT_ORGANISER",
    label: "Event organiser",
    description:
      "Can view every event and analytics, manage every door, scan tickets, override duplicates, and undo admissions.",
    tone: "info",
  },
  {
    name: "ARTIST",
    label: "Artist",
    description: "Can own, edit, and publish their artist profile and themes.",
    tone: "neutral",
  },
];

const PERMISSION_RANK = new Map(
  PERMISSIONS.map((permission, index) => [permission.name as string, index]),
);

export function permissionLabel(permission: string): string {
  return (
    PERMISSIONS.find((entry) => entry.name === permission)?.label ?? permission
  );
}

export function PermissionBadge({ permission }: { permission: string }) {
  const config = PERMISSIONS.find((entry) => entry.name === permission);

  return (
    <StatusBadge tone={config?.tone ?? "neutral"}>
      {config?.label ?? permission}
    </StatusBadge>
  );
}

export function PermissionBadges({
  permissions,
}: {
  permissions: { permission: string }[] | undefined;
}) {
  const names = new Set((permissions ?? []).map((row) => row.permission));
  // Superadmin always carries Admin; one badge says it.
  if (names.has("SUPERADMIN")) names.delete("ADMIN");
  const sorted = [...names].sort(
    (a, b) =>
      (PERMISSION_RANK.get(a) ?? PERMISSIONS.length) -
      (PERMISSION_RANK.get(b) ?? PERMISSIONS.length),
  );

  if (sorted.length === 0) {
    return (
      <span className="text-muted-foreground text-xs">No permissions</span>
    );
  }

  return (
    <div className="flex flex-wrap gap-1">
      {sorted.map((permission) => (
        <PermissionBadge key={permission} permission={permission} />
      ))}
    </div>
  );
}
