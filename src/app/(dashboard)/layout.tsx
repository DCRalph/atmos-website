import Link from "next/link";
import { headers } from "next/headers";

import { ImpersonationBar } from "~/components/impersonation-bar";
import { ThemedLogo } from "~/components/themed-logo";
import { UserMenu } from "~/components/user-menu";
import { UnsavedChangesProvider } from "~/components/admin/unsaved-changes-provider";
import { auth } from "~/server/auth";
import { redirectToLogin } from "~/server/auth-session";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return redirectToLogin();

  return (
    <div className="bg-background text-foreground min-h-dvh text-base">
      {session.session.impersonatedBy && (
        <ImpersonationBar user={session.user} />
      )}
      <header className="frost-bar sticky top-0 z-50 border-b">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-4 px-5">
          <Link href="/dashboard" aria-label="Dashboard" className="shrink-0">
            <ThemedLogo priority className="h-5 w-auto" />
          </Link>
          <UserMenu surface="dashboard" />
        </div>
      </header>
      <UnsavedChangesProvider>{children}</UnsavedChangesProvider>
    </div>
  );
}
