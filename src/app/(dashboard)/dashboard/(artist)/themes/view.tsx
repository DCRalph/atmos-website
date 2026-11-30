"use client";

import Link from "next/link";
import { ArrowLeft, Palette, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty-state";
import { Pending } from "~/components/ui/pending";
import { StatusBadge } from "~/components/ui/status-badge";
import { ThemeSwatch } from "~/components/artist-themes/theme-swatch";

export function DashboardThemesView() {
  const router = useRouter();
  const mineQ = api.artistThemes.listMine.useQuery();
  const publicQ = api.artistThemes.listPublic.useQuery({
    includeSystem: true,
  });
  const createMut = api.artistThemes.create.useMutation({
    onSuccess: (created) => {
      router.push(`/dashboard/themes/${created.id}`);
    },
  });

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-4 pb-10">
      <Button variant="ghost" size="sm" className="-ml-2.5" asChild>
        <Link href="/dashboard">
          <ArrowLeft className="size-4" />
          Dashboard
        </Link>
      </Button>
      <div className="mt-2 flex items-center justify-between gap-3">
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">
          Themes
        </h1>
        <Button
          className="h-11"
          onClick={() => createMut.mutate({ name: "New theme" })}
          disabled={createMut.isPending}
        >
          {createMut.isPending ? <Pending /> : <Plus className="size-4" />}
          New theme
        </Button>
      </div>

      <section className="mt-6">
        <h2 className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
          Mine
        </h2>
        {mineQ.isLoading ? (
          <Loading />
        ) : mineQ.data?.length ? (
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {mineQ.data.map((t) => (
              <ThemeSummaryCard
                key={t.id}
                theme={t}
                href={`/dashboard/themes/${t.id}`}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Palette}
            title="No themes yet"
            description="Make one, or start from a public theme below."
            className="bg-card bg-sheen shadow-glass-panel rounded-lg border"
          />
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
          Public and starters
        </h2>
        {publicQ.isLoading ? (
          <Loading />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {(publicQ.data ?? []).map((t) => (
              <ThemeSummaryCard
                key={t.id}
                theme={t}
                // public themes aren't editable; link to your profile with
                // themeId query to select
                href={`/dashboard/themes?browse=${t.id}`}
                disableEdit
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function Loading() {
  return (
    <div className="text-muted-foreground flex items-center gap-2 py-4">
      <Pending /> Loading...
    </div>
  );
}

function ThemeSummaryCard({
  theme,
  href,
  disableEdit,
}: {
  theme: {
    id: string;
    name: string;
    description: string | null;
    isPublic: boolean;
    isSystem: boolean;
    tokens: unknown;
  };
  href: string;
  disableEdit?: boolean;
}) {
  return (
    <Link
      href={href}
      className="bg-card bg-sheen shadow-glass-panel hover:border-foreground/30 block rounded-lg border p-3.5 transition-colors"
    >
      <ThemeSwatch tokens={theme.tokens} className="mb-2" />
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-medium">{theme.name}</div>
          {theme.description && (
            <div className="text-muted-foreground line-clamp-1 text-xs">
              {theme.description}
            </div>
          )}
        </div>
        <div className="flex gap-1">
          {theme.isSystem && <StatusBadge tone="info">Starter</StatusBadge>}
          {theme.isPublic && !theme.isSystem && (
            <StatusBadge tone="success">Public</StatusBadge>
          )}
          {!theme.isPublic && !theme.isSystem && (
            <StatusBadge>Private</StatusBadge>
          )}
        </div>
      </div>
      {disableEdit && (
        <p className="text-muted-foreground mt-2 text-xs">
          Read-only. Pick or duplicate it from your page.
        </p>
      )}
    </Link>
  );
}
