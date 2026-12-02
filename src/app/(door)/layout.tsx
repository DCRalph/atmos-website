import "~/styles/site.css";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import type { Metadata, Viewport } from "next";

import { ImpersonationBar } from "~/components/impersonation-bar";
import { siteFontVariables } from "~/lib/site-fonts";
import { cn } from "~/lib/utils";
import { auth } from "~/server/auth";
import { redirectToLogin } from "~/server/auth-session";
import { db } from "~/server/db";
import { userHasPermission } from "~/server/utils/permissions";

export const metadata: Metadata = {
  title: { absolute: "Atmos Door" },
  robots: { index: false, follow: false },
};

/**
 * Full-bleed, no pinch-zoom. A door phone gets held one-handed and jostled;
 * an accidental zoom mid-queue is worse than no zoom at all.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

/**
 * The scanner runs outside the site chrome entirely: no nav, no footer, no
 * menu rail. One job, one screen, big targets.
 *
 * Drawn in the site's design system (`.site`), which is the one the iOS app's
 * door uses too, so the two doors look and work the same. `dark` points the
 * status tokens (`text-success`, `bg-danger-soft`) at their bright values,
 * because this surface is black whatever the system theme says.
 */
export default async function DoorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) return redirectToLogin();

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    include: { permissions: true },
  });

  const isAdmin = user ? userHasPermission(user, "ADMIN") : false;
  const isEventOrganiser = user
    ? userHasPermission(user, "EVENT_ORGANISER")
    : false;
  const hasGlobalDoorAccess = isAdmin || isEventOrganiser;
  const assignmentCount =
    user && !hasGlobalDoorAccess
      ? await db.ticketEventStaff.count({ where: { userId: user.id } })
      : 0;

  const canScan = hasGlobalDoorAccess || assignmentCount > 0;

  if (!canScan) {
    redirect("/");
  }

  return (
    <div className={cn("site dark min-h-dvh select-none", siteFontVariables)}>
      {session.session.impersonatedBy && (
        <ImpersonationBar user={session.user} />
      )}
      {children}
    </div>
  );
}
