"use client";

import { useState } from "react";
import { toast } from "sonner";

import { env } from "~/env";
import { api } from "~/trpc/react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { DateTimePicker } from "~/components/ui/datetime-picker";
import { Input } from "~/components/ui/input";
import { CopyButton } from "~/components/admin/short-links/copy-button";
import { QrDownloadButtons } from "~/components/admin/short-links/qr-downloads";
import {
  CAMPAIGN_SOURCE_LABELS,
  CAMPAIGN_SOURCES,
  CAMPAIGN_TYPE_LABELS,
  CAMPAIGN_TYPES,
  campaignShortSlug,
  campaignUrl,
  normaliseTag,
  type CampaignSource,
  type CampaignType,
} from "~/lib/ticketing/campaigns";
import { formatEventDateTime } from "~/lib/ticketing/dates";
import { formatNZD, parsePriceToCents } from "~/lib/ticketing/money";
import { SITE_LINK_DOMAIN, shortLinkUrl } from "~/lib/short-links/domains";
import {
  destinationProblem,
  normaliseSlug,
  slugProblem,
} from "~/lib/short-links/rules";
import { eventEditorHref, eventLabel, type AdminEvent } from "./event-common";
import { EventGate } from "./gates";
import { Choice, Field, Loading, SummaryRow } from "./parts";
import { DonePanel, useSteps, WizardFooter, WizardShell } from "./shell";

const STEPS = [
  { key: "where", label: "Where it runs" },
  { key: "details", label: "Details" },
  { key: "review", label: "Review" },
] as const;

/** Make a campaign for an event: a tagged link, what it cost, when it ran. */
export function CampaignWizard() {
  return (
    <EventGate wizard="campaign">
      {(eventId) => <Loaded eventId={eventId} />}
    </EventGate>
  );
}

function Loaded({ eventId }: { eventId: string }) {
  const event = api.ticketEvents.byId.useQuery({ id: eventId });
  if (event.isPending || !event.data) {
    return (
      <WizardShell wizard="campaign">
        {event.isPending ? (
          <Loading />
        ) : (
          <p className="text-sm">That event is gone.</p>
        )}
      </WizardShell>
    );
  }
  return <Steps event={event.data} />;
}

function Steps({ event }: { event: AdminEvent }) {
  const utils = api.useUtils();
  const steps = useSteps(STEPS);
  const eventPage = `/events/${event.slug}`;

  const [source, setSource] = useState<CampaignSource | null>(null);
  const [medium, setMedium] = useState<CampaignType | null>(null);
  const [name, setName] = useState("");
  const [content, setContent] = useState("");
  const [destination, setDestination] = useState("");
  const [spend, setSpend] = useState("");
  const [startsAt, setStartsAt] = useState<Date | undefined>();
  const [endsAt, setEndsAt] = useState<Date | undefined>();
  const [wantsShort, setWantsShort] = useState(true);
  // Follows the default until edited.
  const [slug, setSlug] = useState<string | null>(null);
  const [made, setMade] = useState<{
    url: string;
    short: { id: string; url: string } | null;
  } | null>(null);

  const tagName = normaliseTag(name);
  const spendCents = spend.trim() ? parsePriceToCents(spend) : 0;
  const target = destination.trim() || eventPage;
  const datesInOrder = !startsAt || !endsAt || endsAt >= startsAt;
  const defaultSlug = campaignShortSlug(event.name, tagName);
  const shortSlug = slug === null ? defaultSlug : normaliseSlug(slug);
  const shortProblem = wantsShort
    ? slugProblem(shortSlug, SITE_LINK_DOMAIN)
    : null;

  const tagContent = normaliseTag(content) || null;
  const targetProblem = destinationProblem(target);

  let link: string | null = null;
  if (source && tagName && !targetProblem) {
    try {
      link = campaignUrl(env.NEXT_PUBLIC_APP_URL, target, {
        source,
        medium,
        name: tagName,
        content: tagContent,
      });
    } catch {
      link = null;
    }
  }

  const detailsProblem = !tagName
    ? "Give it a name."
    : spendCents === null
      ? "Spend is an amount, like 120.00."
      : !datesInOrder
        ? "It can't end before it starts."
        : (targetProblem ?? (link ? null : "That address doesn't look right."));

  const refresh = async () => {
    await Promise.all([
      utils.campaigns.list.invalidate(),
      utils.ticketEvents.byId.invalidate({ id: event.id }),
      utils.ticketAnalytics.invalidate(),
    ]);
  };

  const makeShort = api.campaigns.createShortLink.useMutation();
  const create = api.campaigns.create.useMutation({
    onError: (error) => toast.error(error.message),
  });
  const pending = create.isPending || makeShort.isPending;

  const save = async () => {
    if (!source || !medium || !link) return;
    const campaign = await create
      .mutateAsync({
        eventId: event.id,
        source,
        medium,
        name: tagName,
        content: tagContent ?? "",
        destination: destination.trim(),
        spendCents: spendCents ?? 0,
        startsAt: startsAt ?? null,
        endsAt: endsAt ?? null,
      })
      .catch(() => null);
    if (!campaign) return;

    // The campaign stands without its short link, so a taken path is a
    // warning, not a failure.
    let short: { id: string; url: string } | null = null;
    if (wantsShort) {
      try {
        const created = await makeShort.mutateAsync({
          id: campaign.id,
          // Left as suggested, the server adds digits if it's taken.
          slug: slug === null ? undefined : shortSlug,
        });
        short = {
          id: created.id,
          url: shortLinkUrl(created.domain, created.slug),
        };
      } catch (error) {
        toast.error(
          `Campaign made, but not its short link: ${error instanceof Error ? error.message : "it failed"}. Make one from the Campaigns tab.`,
        );
      }
    }
    toast.success("Campaign created");
    setMade({ url: link, short });
    await refresh();
  };

  // In the picker's zone, so the review reads back the times as picked.
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const ran =
    startsAt || endsAt
      ? [
          startsAt ? formatEventDateTime(startsAt, localZone) : "Before",
          endsAt ? formatEventDateTime(endsAt, localZone) : "onwards",
        ].join(startsAt && endsAt ? " – " : " ")
      : "The whole time";

  return (
    <WizardShell
      wizard="campaign"
      subtitle={eventLabel(event)}
      editorHref={`${eventEditorHref(event.id)}?section=campaigns`}
      steps={steps}
      isDirty={Boolean(source ?? medium ?? name.trim())}
      done={
        made ? (
          <DonePanel
            title="Campaign made"
            description={
              <span className="mt-2 block space-y-3">
                <span className="text-foreground block font-mono text-xs break-all">
                  {made.short?.url ?? made.url}
                </span>
                <span className="flex flex-wrap gap-2">
                  {made.short ? (
                    <>
                      <CopyButton
                        value={made.short.url}
                        label="Copy short link"
                        size="sm"
                      />
                      <CopyButton
                        value={made.url}
                        label="Copy full link"
                        size="sm"
                      />
                      <QrDownloadButtons
                        linkId={made.short.id}
                        host={SITE_LINK_DOMAIN}
                      />
                    </>
                  ) : (
                    <CopyButton value={made.url} label="Copy link" size="sm" />
                  )}
                </span>
                <span className="block">
                  Orders that come through it count as its results on the
                  Campaigns tab
                  {spendCents ? ", and its spend is added to Costs" : ""}.
                </span>
              </span>
            }
            next={[
              { key: "make-code", eventId: event.id },
              { key: "short-link", eventId: event.id },
            ]}
            links={[
              {
                href: `${eventEditorHref(event.id)}?section=campaigns`,
                label: "See every campaign for this event",
              },
            ]}
          />
        ) : undefined
      }
    >
      {steps.step === "where" ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Where does it run?</CardTitle>
              <CardDescription>
                The link carries this, so you can see which places sell.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div
                role="radiogroup"
                aria-label="Where it runs"
                className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5"
              >
                {CAMPAIGN_SOURCES.map((option) => (
                  <Choice
                    key={option}
                    selected={source === option}
                    onSelect={() => setSource(option)}
                    title={CAMPAIGN_SOURCE_LABELS[option]}
                  />
                ))}
              </div>
              <div className="space-y-3">
                <p className="text-sm font-medium">What kind of thing is it?</p>
                <div
                  role="radiogroup"
                  aria-label="Type"
                  className="grid gap-3 sm:grid-cols-3"
                >
                  {CAMPAIGN_TYPES.map((option) => (
                    <Choice
                      key={option}
                      selected={medium === option}
                      onSelect={() => setMedium(option)}
                      title={CAMPAIGN_TYPE_LABELS[option]}
                    />
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
          <WizardFooter
            onNext={steps.next}
            disabled={!source || !medium}
            hint={
              !source
                ? "Pick where it runs."
                : !medium
                  ? "Pick what kind of thing it is."
                  : undefined
            }
          />
        </>
      ) : null}

      {steps.step === "details" ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
              <CardDescription>
                Only the name is needed. The rest makes the results sharper.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <Field
                  id="campaign-name"
                  label="Name"
                  required
                  hint="Saved lowercase with dashes, the way it appears in the link."
                >
                  <Input
                    id="campaign-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="final-release"
                    autoComplete="off"
                  />
                </Field>
                <Field
                  id="campaign-content"
                  label="Version"
                  hint="To tell two versions of the same post apart."
                >
                  <Input
                    id="campaign-content"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="video, photo…"
                    autoComplete="off"
                  />
                </Field>
                <Field
                  id="campaign-destination"
                  label="Goes to"
                  hint="Blank for this event's page."
                  error={
                    destination.trim()
                      ? (targetProblem ?? undefined)
                      : undefined
                  }
                >
                  <Input
                    id="campaign-destination"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder={eventPage}
                    autoComplete="off"
                  />
                </Field>
                <Field
                  id="campaign-spend"
                  label="Spend"
                  hint="What it cost. Added to the event's costs."
                >
                  <Input
                    id="campaign-spend"
                    inputMode="decimal"
                    value={spend}
                    onChange={(e) => setSpend(e.target.value)}
                    placeholder="0.00"
                    className={spendCents === null ? "border-destructive" : ""}
                  />
                </Field>
                <Field id="campaign-start" label="Runs from">
                  <DateTimePicker
                    date={startsAt}
                    onDateChange={setStartsAt}
                    placeholder="Any time"
                    clearable
                  />
                </Field>
                <Field
                  id="campaign-end"
                  label="Runs until"
                  error={
                    datesInOrder ? undefined : "It can't end before it starts."
                  }
                >
                  <DateTimePicker
                    date={endsAt}
                    onDateChange={setEndsAt}
                    placeholder="Still running"
                    clearable
                  />
                </Field>
              </div>
              <p className="text-muted-foreground text-xs">
                Results count only what happened between these dates. Leave both
                empty to count everything.
              </p>
              <div className="rounded-md border border-dashed px-3 py-2 font-mono text-xs break-all">
                {link ?? (
                  <span className="text-muted-foreground">
                    The link appears here once it has a name and somewhere to
                    go.
                  </span>
                )}
              </div>
            </CardContent>
          </Card>
          <WizardFooter
            onBack={steps.back}
            onNext={steps.next}
            disabled={detailsProblem !== null}
            hint={detailsProblem ?? undefined}
          />
        </>
      ) : null}

      {steps.step === "review" && source && medium ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Review</CardTitle>
              <CardDescription>
                Nothing is made until you press Create.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <dl className="divide-border divide-y text-sm">
                <SummaryRow label="Name" value={tagName} />
                <SummaryRow
                  label="Runs on"
                  value={`${CAMPAIGN_SOURCE_LABELS[source]} · ${CAMPAIGN_TYPE_LABELS[medium]}${tagContent ? ` · ${tagContent}` : ""}`}
                />
                <SummaryRow
                  label="Goes to"
                  value={<span className="font-mono text-xs">{target}</span>}
                />
                <SummaryRow
                  label="Spend"
                  value={spendCents ? formatNZD(spendCents) : "Nothing"}
                />
                <SummaryRow label="Counts" value={ran} />
              </dl>
              <div className="space-y-3">
                <label className="flex cursor-pointer items-start gap-3 text-sm">
                  <Checkbox
                    checked={wantsShort}
                    onCheckedChange={(on) => setWantsShort(on === true)}
                    className="mt-0.5"
                  />
                  <span>
                    Make a short link too
                    <span className="text-muted-foreground block text-xs">
                      For posters, bios and anywhere a long link won&apos;t do.
                      Comes with QR codes.
                    </span>
                  </span>
                </label>
                {wantsShort ? (
                  <Field
                    id="campaign-slug"
                    label="Short link"
                    error={shortProblem ?? undefined}
                    hint={
                      slug === null
                        ? "If it's taken, 4 random digits are added to the end."
                        : undefined
                    }
                  >
                    <div className="flex items-center">
                      <span className="bg-muted text-muted-foreground flex h-9 items-center rounded-l-md border border-r-0 px-3 font-mono text-sm">
                        {SITE_LINK_DOMAIN}/
                      </span>
                      <Input
                        id="campaign-slug"
                        value={slug ?? defaultSlug}
                        onChange={(e) => setSlug(e.target.value)}
                        onBlur={() => {
                          if (slug !== null) setSlug(shortSlug);
                        }}
                        className="rounded-l-none font-mono"
                        autoComplete="off"
                      />
                    </div>
                  </Field>
                ) : null}
              </div>
            </CardContent>
          </Card>
          <WizardFooter
            onBack={steps.back}
            label="Create campaign"
            onNext={() => void save()}
            disabled={Boolean(shortProblem) || !link}
            isPending={pending}
          />
        </>
      ) : null}
    </WizardShell>
  );
}
