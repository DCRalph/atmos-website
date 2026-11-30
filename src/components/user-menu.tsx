"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Check, LogIn, LogOut, Monitor, Moon, Palette, Sun } from "lucide-react";

import UserAvatar from "~/components/UserAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Segmented } from "~/components/ui/segmented";
import { StatusBadge } from "~/components/ui/status-badge";
import { authClient } from "~/lib/auth-client";
import {
  type UserMenuSurface,
  userMenuLinks,
  userMenuRole,
} from "~/lib/user-menu";
import { api } from "~/trpc/react";

const themeOptions = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;
type ThemeChoice = (typeof themeOptions)[number]["value"];
const noSubscribe = () => () => undefined;

/** Signs out and drops the cached user, the same way on every surface. */
export function useSignOut() {
  const router = useRouter();
  const utils = api.useUtils();
  return () =>
    authClient.signOut({
      fetchOptions: {
        onSuccess: async () => {
          await utils.user.me.invalidate();
          router.refresh();
        },
      },
    });
}

/**
 * The account menu on themed surfaces (admin, analytics, dashboard): who you
 * are, every surface you can reach, account settings, the theme, sign out.
 * Links come from `userMenuLinks`, which the site's menu shares.
 */
export function UserMenu({
  surface,
  detailed = false,
}: {
  surface: UserMenuSurface;
  /** Show name and email beside the avatar from md up. */
  detailed?: boolean;
}) {
  const { data: user } = api.user.me.useQuery();
  const { theme, setTheme } = useTheme();
  const signOut = useSignOut();
  // The theme is only known on the client; render the control after mount.
  const mounted = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

  if (!user) {
    return (
      <Link
        href="/login"
        className="text-muted-foreground hover:text-foreground inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium"
      >
        <LogIn className="size-4" />
        Sign in
      </Link>
    );
  }

  const links = userMenuLinks(user);
  const role = userMenuRole(user);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="hover:border-border hover:bg-accent-hover hover:shadow-glass focus-visible:ring-ring/50 flex min-w-0 items-center gap-2.5 rounded-md border border-transparent p-1.5 transition-all duration-200 outline-none focus-visible:ring-[3px] motion-reduce:transition-none"
      >
        <UserAvatar
          src={user.image}
          name={user.name ?? user.email}
          className="shadow-glass-sm size-8 shrink-0"
        />
        {detailed && (
          <span className="hidden min-w-0 flex-col text-left md:flex">
            <span className="truncate text-sm font-medium">
              {user.name ?? user.email}
            </span>
            <span className="text-muted-foreground truncate text-xs">
              {user.email}
            </span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex items-center gap-3 py-2">
          <UserAvatar
            src={user.image}
            name={user.name ?? user.email}
            className="shadow-glass-sm size-9 shrink-0"
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold">
              {user.name ?? "Signed in"}
            </span>
            <span className="text-muted-foreground truncate text-xs font-normal">
              {user.email}
            </span>
          </span>
          {role && <StatusBadge tone="neutral">{role}</StatusBadge>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        {links.map((link, i) => (
          <div key={link.href} className="contents">
            {i > 0 && links[i - 1]!.group !== link.group && (
              <DropdownMenuSeparator />
            )}
            <DropdownMenuItem asChild>
              <Link href={link.href}>
                <link.icon />
                <span className="flex-1">{link.label}</span>
                {link.surface === surface && (
                  <Check className="text-muted-foreground" />
                )}
              </Link>
            </DropdownMenuItem>
          </div>
        ))}

        <DropdownMenuSeparator />
        <div className="flex items-center gap-2 px-2 py-1">
          <Palette className="text-muted-foreground size-4" aria-hidden />
          <span className="flex-1 text-sm">Theme</span>
          {mounted && (
            <Segmented
              label="Theme"
              iconOnly
              options={themeOptions}
              value={(theme as ThemeChoice | undefined) ?? "dark"}
              onChange={setTheme}
            />
          )}
        </div>

        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void signOut()}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
