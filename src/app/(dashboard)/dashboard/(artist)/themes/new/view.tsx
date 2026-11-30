"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { api } from "~/trpc/react";
import { Pending } from "~/components/ui/pending";

/**
 * Creates a new empty theme for the caller, then redirects into the editor.
 */
export function NewThemeView() {
  const router = useRouter();
  const createMut = api.artistThemes.create.useMutation({
    onSuccess: (created) => {
      router.replace(`/dashboard/themes/${created.id}`);
    },
  });
  const triggered = useRef(false);

  useEffect(() => {
    if (triggered.current) return;
    triggered.current = true;
    createMut.mutate({ name: "New theme" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="text-muted-foreground flex items-center justify-center gap-2 px-5 py-24">
      {createMut.error ? (
        <span className="text-danger">{createMut.error.message}</span>
      ) : (
        <>
          <Pending />
          Creating theme...
        </>
      )}
    </div>
  );
}
