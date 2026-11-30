"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Field } from "~/components/ui/field";
import { Pending } from "~/components/ui/pending";

/** Make an artist page: pick a handle, then edit the page in place. */
export function DashboardProfileView() {
  const router = useRouter();
  const [handle, setHandle] = useState("");
  const create = api.artistProfiles.ensureMine.useMutation({
    onSuccess: (profile) => router.push(`/artist/${profile.handle}?edit`),
  });

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-4 pb-10">
      <Button variant="ghost" size="sm" className="-ml-2.5" asChild>
        <Link href="/dashboard">
          <ArrowLeft className="size-4" />
          Dashboard
        </Link>
      </Button>
      <h1 className="mt-2 text-[28px] leading-tight font-bold tracking-tight">
        Make your artist page
      </h1>
      <form
        className="bg-card bg-sheen shadow-glass-panel mt-6 flex flex-col gap-4 rounded-lg border px-3.5 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ handle: handle || undefined });
        }}
      >
        <Field
          id="artist-handle"
          label="Address"
          hint="You can change it later."
          error={create.error?.message}
        >
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">/@</span>
            <Input
              id="artist-handle"
              className="h-11"
              value={handle}
              onChange={(e) =>
                setHandle(e.target.value.toLowerCase().replace(/\s/g, "-"))
              }
              placeholder="your-handle"
            />
          </div>
        </Field>
        <Button
          type="submit"
          className="h-11 self-start"
          disabled={create.isPending}
        >
          {create.isPending ? <Pending /> : null}
          Make my page
        </Button>
      </form>
    </main>
  );
}
