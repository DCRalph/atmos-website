"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";

import { api, type RouterOutputs } from "~/trpc/react";
import { authClient } from "~/lib/auth-client";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Field } from "~/components/ui/field";
import { Pending } from "~/components/ui/pending";
import { StatusBadge } from "~/components/ui/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { useConfirm } from "~/components/confirm-provider";
import { SessionsTable } from "~/components/account/sessions-table";
import { SignInMethodRow } from "~/components/account/sign-in-method-row";

type Security = RouterOutputs["user"]["security"];

/** Providers a person can link from the website. Apple is native only. */
const WEB_PROVIDERS = ["google", "wmgx"] as const;

export function AccountView() {
  const { data: me } = api.user.me.useQuery();
  const { data: security, isLoading } = api.user.security.useQuery();

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-4 pb-10">
      <Button variant="ghost" size="sm" className="-ml-2.5" asChild>
        <Link href="/dashboard">
          <ArrowLeft className="size-4" />
          Dashboard
        </Link>
      </Button>
      <h1 className="mt-2 text-[28px] leading-tight font-bold tracking-tight">
        Account
      </h1>

      {me && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="font-medium">{me.name}</span>
          <span className="text-muted-foreground">{me.email}</span>
          {me.emailVerified ? (
            <StatusBadge tone="success" dot>
              Verified
            </StatusBadge>
          ) : (
            <StatusBadge tone="warning" dot>
              Unverified
            </StatusBadge>
          )}
        </div>
      )}

      {isLoading || !security ? (
        <div className="text-muted-foreground flex items-center justify-center gap-2 py-12">
          <Pending />
          Loading...
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-6">
          <PasswordCard security={security} />
          <ConnectedAccountsCard security={security} />
          <SessionsCard security={security} />
        </div>
      )}
    </main>
  );
}

function PasswordCard({ security }: { security: Security }) {
  const confirm = useConfirm();
  const utils = api.useUtils();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOthers, setRevokeOthers] = useState(false);

  const reset = async () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    await utils.user.security.invalidate();
  };
  const changePassword = api.user.changePassword.useMutation({
    onSuccess: async () => {
      toast.success("Password changed");
      await reset();
    },
    onError: (error) => toast.error(error.message),
  });
  const setPassword = api.user.setPassword.useMutation({
    onSuccess: async () => {
      toast.success("Password added");
      await reset();
    },
    onError: (error) => toast.error(error.message),
  });
  const unlink = api.user.unlinkAccount.useMutation({
    onSuccess: async () => {
      toast.success("Password removed");
      await utils.user.security.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const passwordAccount = security.accounts.find(
    (row) => row.providerId === "credential",
  );
  const mismatch = confirmPassword !== "" && confirmPassword !== newPassword;
  const ready =
    newPassword.length >= 8 &&
    newPassword === confirmPassword &&
    (!security.hasPassword || currentPassword !== "");
  const pending = changePassword.isPending || setPassword.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {security.hasPassword ? "Password" : "Add a password"}
        </CardTitle>
        <CardDescription>
          {security.hasPassword
            ? "Change the password you sign in with."
            : "You sign in with a linked account. Add a password to also sign in with your email."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {security.hasPassword && (
          <Field id="current-password" label="Current password">
            <Input
              id="current-password"
              className="h-11"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </Field>
        )}
        <Field id="new-password" label="New password">
          <Input
            id="new-password"
            className="h-11"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </Field>
        <Field
          id="confirm-password"
          label="Confirm new password"
          error={mismatch ? "Passwords don't match" : undefined}
        >
          <Input
            id="confirm-password"
            className="h-11"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            aria-invalid={mismatch}
          />
        </Field>

        {security.hasPassword && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <Checkbox
              checked={revokeOthers}
              onCheckedChange={(value) => setRevokeOthers(Boolean(value))}
            />
            Sign out other devices
          </label>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            className="h-11"
            disabled={!ready || pending}
            onClick={() =>
              security.hasPassword
                ? changePassword.mutate({
                    currentPassword,
                    newPassword,
                    revokeOtherSessions: revokeOthers,
                  })
                : setPassword.mutate({ newPassword })
            }
          >
            {pending ? <Pending /> : null}
            {security.hasPassword ? "Change password" : "Add password"}
          </Button>

          {passwordAccount && (
            <Button
              variant="ghost"
              className="h-11"
              disabled={unlink.isPending || security.accounts.length === 1}
              title={
                security.accounts.length === 1
                  ? "Connect another way to sign in first"
                  : undefined
              }
              onClick={async () => {
                const ok = await confirm({
                  title: "Remove password?",
                  description:
                    "You'll only be able to sign in with your connected accounts.",
                  confirmLabel: "Remove",
                  variant: "destructive",
                });
                if (ok) unlink.mutate({ accountId: passwordAccount.id });
              }}
            >
              Remove password
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function ConnectedAccountsCard({ security }: { security: Security }) {
  const confirm = useConfirm();
  const utils = api.useUtils();
  const [linking, setLinking] = useState(false);
  const unlink = api.user.unlinkAccount.useMutation({
    onSuccess: async () => {
      toast.success("Account disconnected");
      await utils.user.security.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const byProvider = new Map(
    security.accounts.map((row) => [row.providerId, row] as const),
  );
  const onlyMethod = security.accounts.length === 1;

  const disconnect = (providerId: string) => {
    const account = byProvider.get(providerId);
    if (!account) return null;
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={unlink.isPending || onlyMethod}
        title={onlyMethod ? "Add another way to sign in first" : undefined}
        onClick={async () => {
          const ok = await confirm({
            title: "Disconnect account?",
            description: "You'll no longer be able to sign in this way.",
            confirmLabel: "Disconnect",
            variant: "destructive",
          });
          if (ok) unlink.mutate({ accountId: account.id });
        }}
      >
        Disconnect
      </Button>
    );
  };

  const link = async (provider: (typeof WEB_PROVIDERS)[number]) => {
    setLinking(true);
    try {
      // WMGX comes from the generic OAuth plugin, which links through its own endpoint.
      if (provider === "wmgx") {
        await authClient.oauth2.link({
          providerId: provider,
          callbackURL: "/dashboard/account",
        });
      } else {
        await authClient.linkSocial({
          provider,
          callbackURL: "/dashboard/account",
        });
      }
    } catch {
      toast.error("Couldn't start linking. Try again.");
      setLinking(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Connected accounts</CardTitle>
        <CardDescription>
          Sign in with any of these. You need at least one.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {WEB_PROVIDERS.map((provider) => (
          <SignInMethodRow
            key={provider}
            providerId={provider}
            connectedAt={byProvider.get(provider)?.createdAt}
            action={
              disconnect(provider) ?? (
                <Button
                  size="sm"
                  disabled={linking}
                  onClick={() => link(provider)}
                >
                  {linking ? <Pending /> : null}
                  Connect
                </Button>
              )
            }
          />
        ))}
        <SignInMethodRow
          providerId="apple"
          connectedAt={byProvider.get("apple")?.createdAt}
          detail={
            byProvider.has("apple")
              ? undefined
              : "Connect from the Atmos iOS app"
          }
          action={disconnect("apple")}
        />
        <SignInMethodRow
          providerId="credential"
          connectedAt={byProvider.get("credential")?.createdAt}
          detail={security.hasPassword ? undefined : "Not set"}
        />
      </CardContent>
    </Card>
  );
}

function SessionsCard({ security }: { security: Security }) {
  const confirm = useConfirm();
  const utils = api.useUtils();
  const revokeOne = api.user.revokeSession.useMutation({
    onSuccess: () => utils.user.security.invalidate(),
    onError: (error) => toast.error(error.message),
  });
  const revokeOthers = api.user.revokeOtherSessions.useMutation({
    onSuccess: async (result) => {
      toast.success(
        result.count === 1
          ? "Signed out 1 other device"
          : `Signed out ${result.count} other devices`,
      );
      await utils.user.security.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const others = security.sessions.filter((row) => !row.isCurrent).length;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div>
          <CardTitle>Where you&apos;re signed in</CardTitle>
          <CardDescription>
            Sign out anywhere you don&apos;t recognise.
          </CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={revokeOthers.isPending || others === 0}
          onClick={async () => {
            const ok = await confirm({
              title: "Sign out other devices?",
              description: "This device stays signed in.",
              confirmLabel: "Sign out",
            });
            if (ok) revokeOthers.mutate();
          }}
        >
          Sign out other devices
        </Button>
      </CardHeader>
      <CardContent>
        <SessionsTable
          sessions={security.sessions}
          storageKey="account-sessions"
          isRevoking={revokeOne.isPending}
          onRevoke={(sessionId) => revokeOne.mutate({ sessionId })}
        />
      </CardContent>
    </Card>
  );
}
