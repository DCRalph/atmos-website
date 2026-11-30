"use client";

import { toast } from "sonner";

import { Pending } from "~/components/ui/pending";
import { StatTile } from "~/components/admin/stat";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";

/**
 * Sending the Tap to Pay on iPhone launch communications.
 *
 * Apple's App Review checklist requires each of these to reach every eligible
 * user at least once — the push is rows 3.3 and 6.3, the email is row 6.1, and
 * the splash (row 6.2) is shown by the app itself the next time each person
 * opens it. Apple asks how coverage was achieved, which is why the counts are
 * on screen rather than only in the database.
 *
 * The send is idempotent: anybody already recorded is skipped, so this can be
 * pressed again after a partial failure without telling anybody twice.
 *
 * ⚠️ The push and email copy is a structurally correct placeholder. Swap it for
 * the approved 'Value Proposition' and 'Launch' wording from the Tap to Pay on
 * iPhone Marketing Guide before sending for real — see
 * `~/server/ticketing/tap-to-pay-launch`.
 */
export function TapToPayLaunchPanel() {
  const status = api.tapToPay.campaignStatus.useQuery();
  const utils = api.useUtils();

  const send = api.tapToPay.sendLaunchCampaign.useMutation({
    onSuccess: (result) => {
      toast.success(
        `Sent — ${result.pushed} pushed, ${result.emailed} emailed of ${result.eligible} eligible.` +
          (result.emailFailures > 0
            ? ` ${result.emailFailures} email(s) failed and will be retried on the next run.`
            : ""),
      );
      void utils.tapToPay.campaignStatus.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  if (status.isPending) return <Skeleton className="h-48 w-full" />;

  const data = status.data;
  if (!data) return null;

  return (
    <section className="space-y-4">
      <div>
        {/* The full product name, never shortened — Apple's Developer
            Marketing Guidelines, checklist row 1.9. */}
        <h2 className="text-lg font-semibold">
          Tap to Pay on iPhone launch campaign
        </h2>
        <p className="text-muted-foreground text-sm">
          Apple requires every eligible staff member to be told about Tap to Pay
          on iPhone at least once, by push and by email. Safe to run more than
          once — anybody already told is skipped.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Eligible staff" value={data.eligible} />
        <StatTile
          label="Pushed"
          value={<OutOf value={data.pushed} total={data.eligible} />}
        />
        <StatTile
          label="Emailed"
          value={<OutOf value={data.emailed} total={data.eligible} />}
        />
        <StatTile
          label="Seen the splash"
          value={<OutOf value={data.splashSeen} total={data.eligible} />}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          disabled={send.isPending}
          onClick={() => send.mutate({ push: true, email: true })}
        >
          {send.isPending ? <Pending /> : null}
          Send push and email
        </Button>
        <Button
          variant="outline"
          disabled={send.isPending}
          onClick={() => send.mutate({ push: true, email: false })}
        >
          Push only
        </Button>
        <Button
          variant="outline"
          disabled={send.isPending}
          onClick={() => send.mutate({ push: false, email: true })}
        >
          Email only
        </Button>
      </div>

      <p className="text-muted-foreground text-xs">
        The splash screen is shown by the app the next time each person opens
        it, and cannot be sent from here.
      </p>
    </section>
  );
}

/** A count with its total trailing in muted text. */
function OutOf({ value, total }: { value: number; total: number }) {
  return (
    <>
      {value}
      <span className="text-muted-foreground text-sm font-normal">
        {" / "}
        {total}
      </span>
    </>
  );
}
