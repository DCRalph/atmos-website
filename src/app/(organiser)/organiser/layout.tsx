import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { ImpersonationBar } from "~/components/impersonation-bar";
import { ThemedLogo } from "~/components/themed-logo";
import { UserMenu } from "~/components/user-menu";
import { auth } from "~/server/auth";
import { redirectToLogin } from "~/server/auth-session";
import { db } from "~/server/db";
import { canViewEvents } from "~/server/utils/permissions";

export const metadata: Metadata = {
  title: { absolute: "Atmos Events" },
  robots: { index: false, follow: false },
};

export default async function OrganiserLayout({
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
  // Organisers see every event; anyone else needs at least one granted to
  // them, and the procedures behind each page hold them to those.
  if (!user || !(await canViewEvents(user))) redirect("/");

  return (
    <div className="bg-background text-foreground min-h-dvh">
      {session.session.impersonatedBy && (
        <ImpersonationBar user={session.user} />
      )}
      <header className="frost-bar sticky top-0 z-50 border-b">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/organiser/events"
            className="flex items-center gap-2.5 text-sm font-semibold"
          >
            <ThemedLogo priority className="h-4 w-auto" />
            <span className="text-muted-foreground text-[10px] font-medium tracking-[0.2em] uppercase">
              Events
            </span>
          </Link>
          {/* The door scanner is in the user menu, gated on canScan. */}
          <UserMenu surface="analytics" />
        </div>
      </header>
      <main className="mx-auto max-w-7xl">{children}</main>
    </div>
  );
}
