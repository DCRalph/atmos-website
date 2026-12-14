"use client";

import {
  CalendarDays,
  ChevronDown,
  Download,
  Inbox,
  LayoutGrid,
  List,
  LogOut,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  User,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";

import { AdminSection } from "~/components/admin/admin-section";
import { Bar, GroupHeading } from "~/components/admin/dashboard/parts";
import { DetailRow } from "~/components/admin/detail-row";
import { Panel } from "~/components/admin/panel";
import { SaveStatusPill, type SaveStatus } from "~/components/admin/save-status";
import { StatStrip, StatTile } from "~/components/admin/stat";
import { useConfirm } from "~/components/confirm-provider";
import { DataTable, type DataTableColumn } from "@wmgx/data-table";
import { Alert } from "~/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "~/components/ui/breadcrumb";
import { Button } from "~/components/ui/button";
import { Calendar } from "~/components/ui/calendar";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { DatePicker } from "~/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { EmptyState } from "~/components/ui/empty-state";
import { Field } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { PaginationControls } from "~/components/ui/pagination-controls";
import { Pending } from "~/components/ui/pending";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import {
  SearchableSelect,
  type SearchableOption,
} from "~/components/ui/searchable-select";
import { Segmented } from "~/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Separator } from "~/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { Skeleton } from "~/components/ui/skeleton";
import { StatusBadge } from "~/components/ui/status-badge";
import { Switch } from "~/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Textarea } from "~/components/ui/textarea";
import { TimeField } from "~/components/ui/time-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

/* ── Page frame ──────────────────────────────────────────────────────────── */

const SECTIONS = [
  ["tokens", "Colour tokens"],
  ["glass", "Glass tiers"],
  ["type", "Type scale"],
  ["buttons", "Buttons"],
  ["badges", "Badges and chips"],
  ["alerts", "Alerts and toasts"],
  ["inputs", "Inputs"],
  ["calendar", "Calendar"],
  ["nav", "Tabs and breadcrumbs"],
  ["stats", "Stats and details"],
  ["feedback", "Progress and loading"],
  ["misc", "Avatar, tooltip, separator"],
  ["overlays", "Overlays"],
  ["cards", "Cards and panels"],
  ["datatable", "DataTable"],
  ["page", "Page header"],
  ["empty", "Empty state"],
] as const;

type SectionId = (typeof SECTIONS)[number][0];

/** One gallery block: a title, the files to edit, then the examples. */
function Section({
  id,
  source,
  children,
}: {
  id: SectionId;
  source: string[];
  children: ReactNode;
}) {
  const title = SECTIONS.find(([key]) => key === id)?.[1];
  return (
    <section id={id} className="scroll-mt-20">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {source.map((path) => (
          <code key={path} className="text-muted-foreground font-mono text-[11px]">
            {path}
          </code>
        ))}
      </div>
      <div className="bg-card bg-sheen shadow-glass-panel flex flex-col gap-5 rounded-lg border p-4 sm:p-5">
        {children}
      </div>
    </section>
  );
}

/** A labelled row of examples inside a section. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-muted-foreground mb-2 text-[11px] font-semibold tracking-wide uppercase">
        {label}
      </p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/* ── Sample data ─────────────────────────────────────────────────────────── */

type SampleGig = {
  id: string;
  title: string;
  venue: string;
  status: "on-sale" | "low-stock" | "draft" | "past";
  sold: number;
  date: Date;
  featured: boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.now();

const GIGS: SampleGig[] = [
  "Summer Sessions",
  "Atmos Live 07",
  "Warehouse NYE",
  "Basement Tapes",
  "Harbour Day Party",
  "Late Shift",
].flatMap((title, index) =>
  [0, 1, 2].map((round) => ({
    id: `gig-${index}-${round}`,
    title: round === 0 ? title : `${title} ${round + 1}`,
    venue: ["Meow", "San Fran", "Valhalla", "Rogue & Vagabond"][(index + round) % 4]!,
    status: (["on-sale", "low-stock", "draft", "past"] as const)[(index + round) % 4]!,
    sold: (index * 137 + round * 61) % 1000,
    date: new Date(NOW + (index * 9 - round * 30) * DAY_MS),
    featured: (index + round) % 3 === 0,
  })),
);

const GIG_STATUS = {
  "on-sale": { label: "On sale", dotClassName: "bg-success" },
  "low-stock": { label: "Low stock", dotClassName: "bg-warning" },
  draft: { label: "Draft", dotClassName: "bg-info" },
  past: { label: "Past", dotClassName: "bg-muted-foreground" },
} as const satisfies Record<SampleGig["status"], { label: string; dotClassName: string }>;

const GIG_COLUMNS: DataTableColumn<SampleGig>[] = [
  { id: "title", header: "Gig", accessor: (row) => row.title, sortable: true },
  {
    id: "venue",
    header: "Venue",
    accessor: (row) => row.venue,
    sortable: true,
    filterable: true,
  },
  {
    id: "status",
    header: "Status",
    type: "badge",
    accessor: (row) => row.status,
    filterable: true,
    options: Object.entries(GIG_STATUS).map(([value, meta]) => ({ value, ...meta })),
    badge: (value) => ({
      ...GIG_STATUS[value as SampleGig["status"]],
      variant: "outline",
    }),
  },
  {
    id: "sold",
    header: "Sold",
    type: "number",
    accessor: (row) => row.sold,
    sortable: true,
    align: "right",
  },
  { id: "date", header: "Date", type: "date", accessor: (row) => row.date, sortable: true },
  {
    id: "featured",
    header: "Featured",
    type: "boolean",
    accessor: (row) => row.featured,
    filterable: true,
  },
];

const VENUES: SearchableOption[] = [
  { value: "meow", label: "Meow", description: "Edward Street, Te Aro" },
  { value: "san-fran", label: "San Fran", description: "Cuba Street" },
  { value: "valhalla", label: "Valhalla", description: "Vivian Street" },
  { value: "rogue", label: "Rogue & Vagabond", description: "Garrett Street" },
];

/* ── Gallery ─────────────────────────────────────────────────────────────── */

/**
 * Every shared component and style token on one page, in light and dark, so
 * they can be checked and tuned together. Each section names the files that
 * own what it shows, so a tweak there shows up here.
 */
export function ComponentGallery() {
  const { resolvedTheme, setTheme } = useTheme();
  const mode = resolvedTheme === "light" ? "light" : "dark";
  // Client-only: the theme and sample dates differ from the server render.
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  if (!mounted) return null;

  return (
    <div className="bg-background text-foreground min-h-dvh text-sm">
      <header className="frost sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3 sm:px-6">
        <h1 className="text-[17px] font-semibold">Component gallery</h1>
        <span className="text-muted-foreground hidden text-xs sm:inline">
          Tokens in src/styles/globals.css, rules in docs/style-guide.html
        </span>
        <Segmented
          label="Theme"
          className="ml-auto"
          value={mode}
          onChange={setTheme}
          options={[
            { value: "light", label: "Light", icon: Sun },
            { value: "dark", label: "Dark", icon: Moon },
          ]}
        />
      </header>

      <div className="flex gap-6 px-4 pt-4 pb-16 sm:px-6">
        <nav className="sticky top-[76px] hidden h-fit w-44 shrink-0 lg:block">
          {SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="text-muted-foreground hover:text-foreground hover:glass-hover block rounded-md px-2 py-1 text-xs"
            >
              {label}
            </a>
          ))}
        </nav>

        <main className="flex min-w-0 flex-1 flex-col gap-8">
          <TokensSection />
          <GlassSection />
          <TypeSection />
          <ButtonsSection />
          <BadgesSection />
          <AlertsSection />
          <InputsSection />
          <CalendarSection />
          <NavSection />
          <StatsSection />
          <FeedbackSection />
          <MiscSection />
          <OverlaysSection />
          <CardsSection />
          <DataTableSection />
          <PageSection />
          <EmptySection />
        </main>
      </div>
    </div>
  );
}

/* ── Sections ────────────────────────────────────────────────────────────── */

// Full class names, so Tailwind sees them.
const SURFACES = [
  ["bg-background", "bg-background"],
  ["bg-card", "bg-card"],
  ["bg-popover", "bg-popover"],
  ["bg-muted", "bg-muted"],
  ["bg-accent", "bg-accent"],
  ["bg-accent-hover", "bg-accent-hover"],
  ["bg-primary", "bg-primary"],
  ["bg-sidebar", "bg-sidebar"],
] as const;

const STATUS_TOKENS = [
  ["success", "text-success", "bg-success-soft border-success-border", "bg-success-solid"],
  ["warning", "text-warning", "bg-warning-soft border-warning-border", "bg-warning-solid"],
  ["danger", "text-danger", "bg-danger-soft border-danger-border", "bg-danger-solid"],
  ["info", "text-info", "bg-info-soft border-info-border", "bg-info-solid"],
] as const;

function TokensSection() {
  return (
    <Section id="tokens" source={["src/styles/globals.css"]}>
      <Row label="Surfaces">
        {SURFACES.map(([name, className]) => (
          <div key={name} className="flex w-28 flex-col gap-1">
            <span className={cn("h-12 rounded-md border", className)} />
            <code className="text-muted-foreground font-mono text-[11px]">{name}</code>
          </div>
        ))}
      </Row>
      <Row label="Text">
        <span className="text-foreground">text-foreground</span>
        <span className="text-muted-foreground">text-muted-foreground</span>
        <span className="text-admin-accent-text font-medium">text-admin-accent-text</span>
      </Row>
      <Row label="Status: text, soft, solid">
        {STATUS_TOKENS.map(([name, text, soft, solid]) => (
          <div key={name} className="flex items-center gap-1.5">
            <span className={cn("w-16 font-medium", text)}>{name}</span>
            <span className={cn("size-8 shrink-0 rounded-md border", soft)} />
            <span className={cn("size-8 shrink-0 rounded-md", solid)} />
          </div>
        ))}
      </Row>
      <Row label="Accent">
        <span className="bg-admin-accent text-admin-accent-ink rounded-md px-3 py-1.5 text-xs font-semibold">
          bg-admin-accent
        </span>
        <span className="border-border rounded-md border px-3 py-1.5 text-xs">border-border</span>
        <span className="border-input rounded-md border px-3 py-1.5 text-xs">border-input</span>
      </Row>
    </Section>
  );
}

function GlassSection() {
  return (
    <Section id="glass" source={["src/styles/globals.css", "docs/style-guide.html §03b"]}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
            Raised
          </p>
          <div className="bg-primary bg-sheen-fill text-primary-foreground shadow-glass rounded-md px-3 py-2 text-xs">
            shadow-glass + bg-sheen-fill
          </div>
          <div className="bg-background bg-sheen shadow-glass-sm rounded-md border px-3 py-2 text-xs">
            shadow-glass-sm + bg-sheen
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
            Panel
          </p>
          <div className="bg-card bg-sheen shadow-glass-panel rounded-lg border px-3 py-6 text-xs">
            shadow-glass-panel + bg-sheen
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
            Recessed
          </p>
          <div className="bg-muted shadow-recess rounded-md px-3 py-6 text-xs">shadow-recess</div>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
            Frosted
          </p>
          <div className="relative overflow-hidden rounded-lg border">
            <div className="flex flex-col gap-1 p-3 text-xs">
              {GIGS.slice(0, 4).map((gig) => (
                <span key={gig.id} className="text-muted-foreground">
                  {gig.title}
                </span>
              ))}
            </div>
            <div className="frost absolute inset-x-2 top-5 rounded-md border px-3 py-2 text-xs font-medium">
              frost
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

function TypeSection() {
  return (
    <Section id="type" source={["docs/style-guide.html §04"]}>
      <div className="flex flex-col gap-3">
        <p className="text-2xl font-bold tracking-tight">Page title 24 / 700</p>
        <p className="text-lg font-semibold">Table title 18 / 600</p>
        <p className="text-sm font-semibold">Panel title 14 / 600</p>
        <p className="text-sm">Body, cells and inputs 14 / 400. Pōneke, Ōtautahi.</p>
        <p className="text-muted-foreground text-xs">Hint and meta 12, muted</p>
        <p className="text-muted-foreground text-xs tracking-wide uppercase">Stat label</p>
        <p className="text-2xl font-semibold tabular-nums">$12,480.00 · 842 / 1,000</p>
        <p className="font-mono text-[13px]">gig_01HZX4 · mono 13</p>
      </div>
    </Section>
  );
}

function ButtonsSection() {
  return (
    <Section id="buttons" source={["src/components/ui/button.tsx"]}>
      <Row label="Variants">
        <Button>Default</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive">Destructive</Button>
        <Button variant="link">Link</Button>
      </Row>
      <Row label="Sizes">
        <Button size="sm">Small</Button>
        <Button>Default</Button>
        <Button size="lg">Large</Button>
        <Button size="icon-sm" variant="outline" aria-label="Edit">
          <Pencil />
        </Button>
        <Button size="icon" variant="outline" aria-label="Add">
          <Plus />
        </Button>
        <Button size="icon-lg" variant="ghost" aria-label="Settings">
          <Settings />
        </Button>
      </Row>
      <Row label="With icons, disabled">
        <Button>
          <Plus /> New gig
        </Button>
        <Button variant="outline">
          <Download /> Export
        </Button>
        <Button variant="destructive">
          <Trash2 /> Delete
        </Button>
        <Button disabled>Disabled</Button>
        <Button variant="outline" disabled>
          Disabled
        </Button>
      </Row>
    </Section>
  );
}

function BadgesSection() {
  return (
    <Section
      id="badges"
      source={["src/components/ui/status-badge.tsx", "src/components/ui/badge.tsx"]}
    >
      <Row label="StatusBadge">
        <StatusBadge tone="success">On sale</StatusBadge>
        <StatusBadge tone="warning">Low stock</StatusBadge>
        <StatusBadge tone="danger">Refunded</StatusBadge>
        <StatusBadge tone="info">Draft</StatusBadge>
        <StatusBadge tone="neutral">Past</StatusBadge>
        <StatusBadge tone="accent">Live now</StatusBadge>
      </Row>
      <Row label="StatusBadge with dot">
        <StatusBadge tone="success" dot>
          Paid
        </StatusBadge>
        <StatusBadge tone="warning" dot>
          Unsaved
        </StatusBadge>
        <StatusBadge tone="danger" dot>
          Failed
        </StatusBadge>
        <StatusBadge tone="info" dot>
          Test mode
        </StatusBadge>
        <StatusBadge tone="neutral" dot>
          Hidden
        </StatusBadge>
      </Row>
      <Row label="Badge">
        <Badge>Default</Badge>
        <Badge variant="secondary">Secondary</Badge>
        <Badge variant="outline">Outline</Badge>
        <Badge variant="destructive">Destructive</Badge>
      </Row>
    </Section>
  );
}

function AlertsSection() {
  return (
    <Section
      id="alerts"
      source={["src/components/ui/alert.tsx", "src/components/app-toaster.tsx"]}
    >
      <div className="grid gap-3 lg:grid-cols-2">
        <Alert tone="info" title="Test mode">
          Payments go to Stripe test keys.
        </Alert>
        <Alert tone="success" title="Payout sent">
          $4,210.00 lands in 2 working days.
        </Alert>
        <Alert
          tone="warning"
          title="Low stock"
          action={
            <Button size="sm" variant="outline">
              Add tickets
            </Button>
          }
        >
          58 left in General admission.
        </Alert>
        <Alert tone="danger" title="Refund failed">
          The card was cancelled. Try another method.
        </Alert>
      </div>
      <Row label="Toasts">
        <Button variant="outline" onClick={() => toast("Gig saved")}>
          Default
        </Button>
        <Button variant="outline" onClick={() => toast.success("Payout sent")}>
          Success
        </Button>
        <Button variant="outline" onClick={() => toast.warning("58 tickets left")}>
          Warning
        </Button>
        <Button variant="outline" onClick={() => toast.error("Refund failed")}>
          Error
        </Button>
        <Button variant="outline" onClick={() => toast.info("Doors at 8pm")}>
          Info
        </Button>
      </Row>
    </Section>
  );
}

function InputsSection() {
  const [venue, setVenue] = useState<string | null>("meow");
  const [doors, setDoors] = useState<number | null>(20 * 60);
  const [date, setDate] = useState<Date | undefined>(new Date(NOW + 3 * DAY_MS));
  const [view, setView] = useState<"grid" | "list">("grid");
  const [range, setRange] = useState<"7d" | "30d" | "all">("30d");
  const [salesOpen, setSalesOpen] = useState(true);
  const [waitlist, setWaitlist] = useState(false);
  return (
    <Section
      id="inputs"
      source={[
        "src/components/ui/field.tsx",
        "input.tsx",
        "select.tsx",
        "searchable-select.tsx",
        "segmented.tsx",
      ]}
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Field id="g-title" label="Title" hint="Shown on the ticket page." required>
          <Input id="g-title" defaultValue="Summer Sessions" />
        </Field>
        <Field id="g-search" label="Search">
          <div className="relative">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input id="g-search" placeholder="Find a gig" className="pl-9" />
          </div>
        </Field>
        <Field id="g-email" label="Email" error="Enter a valid email.">
          <Input id="g-email" defaultValue="sam@" aria-invalid />
        </Field>
        <Field id="g-status" label="Status">
          <Select defaultValue="on-sale">
            <SelectTrigger id="g-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(GIG_STATUS).map(([value, meta]) => (
                <SelectItem key={value} value={value}>
                  {meta.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="g-venue" label="Venue">
          <SearchableSelect
            id="g-venue"
            value={venue}
            onChange={setVenue}
            options={VENUES}
            clearLabel="No venue"
          />
        </Field>
        <Field id="g-disabled" label="Disabled">
          <Input id="g-disabled" defaultValue="Locked after sale" disabled />
        </Field>
        <Field id="g-doors" label="Doors">
          <TimeField value={doors} onChange={setDoors} ariaLabel="Doors" />
        </Field>
        <Field label="Date">
          <DatePicker date={date} onDateChange={setDate} />
        </Field>
        <Field id="g-notes" label="Notes" hint="140 characters at most." className="md:col-span-2 xl:col-span-1">
          <Textarea id="g-notes" placeholder="Anything the door team should know" />
        </Field>
      </div>
      <Row label="Checkbox and switch">
        <label className="flex items-center gap-2">
          <Checkbox defaultChecked /> Featured
        </label>
        <label className="flex items-center gap-2">
          <Checkbox /> Hidden
        </label>
        <label className="flex items-center gap-2">
          <Checkbox disabled /> Disabled
        </label>
        <label className="ml-4 flex items-center gap-2">
          <Switch checked={salesOpen} onCheckedChange={setSalesOpen} /> Sales open
        </label>
        <label className="flex items-center gap-2">
          <Switch checked={waitlist} onCheckedChange={setWaitlist} /> Waitlist
        </label>
      </Row>
      <Row label="Segmented">
        <Segmented
          label="Range"
          value={range}
          onChange={setRange}
          options={[
            { value: "7d", label: "7d" },
            { value: "30d", label: "30d" },
            { value: "all", label: "All time" },
          ]}
        />
        <Segmented
          label="View"
          iconOnly
          value={view}
          onChange={setView}
          options={[
            { value: "grid", label: "Grid", icon: LayoutGrid },
            { value: "list", label: "List", icon: List },
          ]}
        />
      </Row>
    </Section>
  );
}

function CalendarSection() {
  const [day, setDay] = useState<Date | undefined>(new Date(NOW + 2 * DAY_MS));
  return (
    <Section id="calendar" source={["src/components/ui/calendar.tsx"]}>
      <div className="flex flex-wrap gap-4">
        <Calendar
          mode="single"
          selected={day}
          onSelect={setDay}
          className="bg-card shadow-glass-panel rounded-lg border"
        />
        <Calendar
          mode="single"
          captionLayout="dropdown"
          selected={day}
          onSelect={setDay}
          className="bg-card shadow-glass-panel rounded-lg border"
        />
      </div>
    </Section>
  );
}

function NavSection() {
  return (
    <Section
      id="nav"
      source={["src/components/ui/tabs.tsx", "src/components/ui/breadcrumb.tsx"]}
    >
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">
            <LayoutGrid /> Overview
          </TabsTrigger>
          <TabsTrigger value="tickets">Tickets</TabsTrigger>
          <TabsTrigger value="media">Media</TabsTrigger>
          <TabsTrigger value="disabled" disabled>
            Disabled
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="text-muted-foreground pt-2">
          Overview content.
        </TabsContent>
        <TabsContent value="tickets" className="text-muted-foreground pt-2">
          Tickets content.
        </TabsContent>
        <TabsContent value="media" className="text-muted-foreground pt-2">
          Media content.
        </TabsContent>
      </Tabs>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="#nav">Admin</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink href="#nav">Gigs</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Summer Sessions</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    </Section>
  );
}

function StatsSection() {
  return (
    <Section
      id="stats"
      source={["src/components/admin/stat.tsx", "src/components/admin/detail-row.tsx"]}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Revenue" value="$12,480" sub="This month" tone="accent" />
        <StatTile label="Sold" value="842" sub="of 1,000" />
        <StatTile label="Refunds" value="-$320" sub="4 orders" tone="loss" />
        <StatTile label="Growth" value="+18%" sub="vs last month" tone="gain" />
      </div>
      <StatStrip
        items={[
          { label: "Views", value: "18,204" },
          { label: "Conversion", value: "4.6%" },
          { label: "Arrivals", value: "612", sub: "73% of sold" },
          { label: "Payout", value: "$11,032", tone: "gain" },
        ]}
      />
      <dl className="flex max-w-sm flex-col gap-1.5">
        <DetailRow label="Order" value="#A1042" />
        <DetailRow label="Tickets" value="2 × General admission" />
        <DetailRow label="Total" value="$64.00" />
      </dl>
    </Section>
  );
}

function FeedbackSection() {
  const [status, setStatus] = useState<SaveStatus>("dirty");
  return (
    <Section
      id="feedback"
      source={[
        "src/components/admin/dashboard/parts.tsx",
        "ui/skeleton.tsx",
        "ui/pending.tsx",
        "admin/save-status.tsx",
      ]}
    >
      <Row label="Bar">
        <div className="flex w-full max-w-sm flex-col gap-2">
          <Bar value={0.12} />
          <Bar value={0.58} />
          <Bar value={1} />
        </div>
      </Row>
      <Row label="Skeleton">
        <div className="flex w-full max-w-sm flex-col gap-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-9 w-full" />
        </div>
      </Row>
      <Row label="Pending">
        <Pending />
        <Button disabled>
          <Pending /> Saving
        </Button>
      </Row>
      <Row label="Save status">
        <Segmented
          label="Save status"
          value={status}
          onChange={setStatus}
          options={(["dirty", "saving", "saved", "error"] as const).map((value) => ({
            value,
            label: value,
          }))}
        />
        <SaveStatusPill status={status} errorMessage="Network error" />
      </Row>
    </Section>
  );
}

function MiscSection() {
  return (
    <Section
      id="misc"
      source={["src/components/ui/avatar.tsx", "ui/tooltip.tsx", "ui/separator.tsx"]}
    >
      <Row label="Avatar">
        <Avatar className="size-8">
          <AvatarFallback>SR</AvatarFallback>
        </Avatar>
        <Avatar>
          <AvatarFallback>WG</AvatarFallback>
        </Avatar>
        <Avatar className="size-12">
          <AvatarFallback>
            <User className="size-5" />
          </AvatarFallback>
        </Avatar>
      </Row>
      <Row label="Tooltip">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Download">
              <Download />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Download CSV</TooltipContent>
        </Tooltip>
      </Row>
      <Row label="Separator">
        <div className="flex h-5 items-center gap-3">
          <span>Gigs</span>
          <Separator orientation="vertical" />
          <span>Venues</span>
          <Separator orientation="vertical" />
          <span>Artists</span>
        </div>
      </Row>
    </Section>
  );
}

function OverlaysSection() {
  const confirm = useConfirm();
  const [hidden, setHidden] = useState(false);
  return (
    <Section
      id="overlays"
      source={[
        "src/components/ui/dialog.tsx",
        "alert-dialog.tsx",
        "sheet.tsx",
        "dropdown-menu.tsx",
        "popover.tsx",
        "confirm-provider.tsx",
      ]}
    >
      <Row label="Dialogs and sheet">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline">Dialog</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit gig</DialogTitle>
              <DialogDescription>Changes show on the ticket page.</DialogDescription>
            </DialogHeader>
            <Field id="d-title" label="Title">
              <Input id="d-title" defaultValue="Summer Sessions" />
            </Field>
            <DialogFooter>
              <Button variant="outline">Cancel</Button>
              <Button>Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline">Alert dialog</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Summer Sessions?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes the gig and its media. Tickets already sold stay valid.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction>Delete gig</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Button
          variant="outline"
          onClick={() =>
            void confirm({
              title: "Refund this order?",
              description: "$64.00 goes back to the card.",
              confirmLabel: "Refund",
              variant: "destructive",
            })
          }
        >
          useConfirm
        </Button>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline">Sheet</Button>
          </SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Order #A1042</SheetTitle>
              <SheetDescription>Sam Rangi · 2 tickets</SheetDescription>
            </SheetHeader>
            <dl className="flex flex-col gap-1.5 px-4 text-sm">
              <DetailRow label="Total" value="$64.00" />
              <DetailRow label="Status" value={<StatusBadge tone="success">Paid</StatusBadge>} />
            </dl>
          </SheetContent>
        </Sheet>
      </Row>
      <Row label="Menu and popover">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              Menu <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            <DropdownMenuLabel>Summer Sessions</DropdownMenuLabel>
            <DropdownMenuItem>
              <Pencil /> Edit <DropdownMenuShortcut>⌘E</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem>
              <CalendarDays /> Reschedule
            </DropdownMenuItem>
            <DropdownMenuCheckboxItem checked={hidden} onCheckedChange={setHidden}>
              Hidden
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive">
              <Trash2 /> Delete
            </DropdownMenuItem>
            <DropdownMenuItem>
              <LogOut /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline">Popover</Button>
          </PopoverTrigger>
          <PopoverContent className="flex flex-col gap-2">
            <p className="font-semibold">Doors</p>
            <p className="text-muted-foreground">8pm until late. ID required.</p>
          </PopoverContent>
        </Popover>
      </Row>
    </Section>
  );
}

function CardsSection() {
  return (
    <Section id="cards" source={["src/components/ui/card.tsx", "src/components/admin/panel.tsx"]}>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Card</CardTitle>
            <CardDescription>For forms and settings, not around a DataTable.</CardDescription>
          </CardHeader>
          <CardContent className="text-muted-foreground">Body content.</CardContent>
          <CardFooter className="gap-2">
            <Button size="sm">Save</Button>
            <Button size="sm" variant="ghost">
              Cancel
            </Button>
          </CardFooter>
        </Card>
        <Panel title="Panel" aside={<StatusBadge tone="accent">Live</StatusBadge>}>
          <GroupHeading aside="3">Tonight</GroupHeading>
          <dl className="flex flex-col gap-1.5">
            <DetailRow label="Arrived" value="612" />
            <DetailRow label="Sold" value="842" />
            <DetailRow label="Door sales" value="$1,240" />
          </dl>
        </Panel>
      </div>
    </Section>
  );
}

function DataTableSection() {
  const [page, setPage] = useState(2);
  return (
    <Section
      id="datatable"
      source={["src/components/data-table-provider.tsx", "src/components/ui/pagination-controls.tsx"]}
    >
      <DataTable
        title="Gigs"
        columns={GIG_COLUMNS}
        data={GIGS}
        getRowId={(row) => row.id}
        enableSearch
        enablePagination
        enableSelection
        searchPlaceholder="Search gigs"
        bulkActions={[
          { label: "Delete", icon: Trash2, variant: "destructive", onClick: () => undefined },
        ]}
      />
      <DataTable
        title="Loading"
        columns={GIG_COLUMNS}
        data={[]}
        getRowId={(row) => row.id}
        isLoading
        loadingRows={3}
      />
      <DataTable
        title="Empty"
        columns={GIG_COLUMNS}
        data={[]}
        getRowId={(row) => row.id}
        emptyMessage="No gigs yet."
      />
      <PaginationControls
        pagination={{ total: 184, page, limit: 20, totalPages: 10 }}
        onPageChange={setPage}
      />
    </Section>
  );
}

function PageSection() {
  return (
    <Section id="page" source={["src/components/admin/admin-section.tsx"]}>
      <div className="bg-background -mx-4 rounded-lg border sm:-mx-5">
        <AdminSection
          title="Summer Sessions"
          backLink={{ href: "#page", label: "Gigs" }}
          actions={
            <>
              <Button variant="outline" size="sm">
                Preview
              </Button>
              <Button size="sm">Publish</Button>
            </>
          }
        >
          <p className="text-muted-foreground">Page body.</p>
        </AdminSection>
      </div>
    </Section>
  );
}

function EmptySection() {
  return (
    <Section id="empty" source={["src/components/ui/empty-state.tsx"]}>
      <EmptyState
        icon={Inbox}
        title="No orders yet"
        description="Orders show here once tickets go on sale."
        action={<Button size="sm">Open sales</Button>}
      />
    </Section>
  );
}
