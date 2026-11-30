"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "~/components/ui/button";
import { ThemeEditor } from "~/components/artist-themes/theme-editor";

/** The theme editor runs wider than the rest of the dashboard: it sits beside a live preview. */
export function ThemeEditPageView({ id }: { id: string }) {
  return (
    <main className="mx-auto w-full max-w-[1400px] px-5 pt-4 pb-10">
      <Button variant="ghost" size="sm" className="-ml-2.5" asChild>
        <Link href="/dashboard/themes">
          <ArrowLeft className="size-4" />
          Themes
        </Link>
      </Button>
      <h1 className="mt-2 mb-4 text-[28px] leading-tight font-bold tracking-tight">
        Edit theme
      </h1>
      <ThemeEditor themeId={id} mode="self" />
    </main>
  );
}
