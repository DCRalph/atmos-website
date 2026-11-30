"use client";

import { useState } from "react";
import { Pending } from "~/components/ui/pending";
import { StatusBadge } from "~/components/ui/status-badge";
import { Calendar, CheckCircle2, Search, XCircle } from "lucide-react";

import { api } from "~/trpc/react";
import UserAvatar from "~/components/UserAvatar";
import { Input } from "~/components/ui/input";
import { DataTable, type DataTableColumn } from "~/components/data-table";
import { useDebouncedValue } from "~/hooks/use-debounced-value";
import { formatDate, formatDateTime } from "~/lib/date-utils";
import { LoginMethodBadge, PermissionBadges } from "./user-badges";

export function UsersManager() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search).trim();

  const {
    data: users,
    isLoading,
    isFetching,
  } = api.users.getAll.useQuery(
    debouncedSearch ? { search: debouncedSearch } : undefined,
  );

  const rows = users ?? [];
  type UserRow = (typeof rows)[number];
  const columns: DataTableColumn<UserRow>[] = [
    {
      id: "user",
      header: "User",
      sortable: true,
      accessor: (user) => user.name,
      cell: (user) => (
        <div className="flex items-center gap-3">
          <UserAvatar
            className="size-8 shrink-0"
            src={user.image}
            name={user.name}
          />
          <div>
            <div className="font-medium">{user.name}</div>
            <div className="text-muted-foreground text-sm">{user.email}</div>
          </div>
        </div>
      ),
    },
    {
      id: "permissions",
      header: "Permissions",
      cell: (user) => <PermissionBadges permissions={user.permissions} />,
    },
    {
      id: "lastLogin",
      header: "Last login",
      sortable: true,
      accessor: (user) => user.lastLoginAt,
      cell: (user) => (
        <div className="flex flex-col gap-1">
          <LoginMethodBadge method={user.lastLoginMethod} />
          {user.lastLoginAt ? (
            <span className="text-muted-foreground text-xs">
              {formatDateTime(user.lastLoginAt)}
            </span>
          ) : user.lastLoginMethod ? null : (
            <span className="text-muted-foreground text-xs">Never</span>
          )}
        </div>
      ),
    },
    {
      id: "verified",
      header: "Verified",
      sortable: true,
      accessor: (user) => user.emailVerified,
      cell: (user) =>
        user.emailVerified ? (
          <StatusBadge tone="success">
            <CheckCircle2 aria-hidden />
            Verified
          </StatusBadge>
        ) : (
          <StatusBadge>
            <XCircle aria-hidden />
            Unverified
          </StatusBadge>
        ),
    },
    {
      id: "created",
      header: "Created",
      sortable: true,
      accessor: (user) => user.createdAt,
      cell: (user) => (
        <div className="text-muted-foreground flex items-center gap-1 text-sm">
          <Calendar className="h-3 w-3" aria-hidden />
          {formatDate(user.createdAt, "short")}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="relative mb-4 max-w-sm">
        <Search
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
          aria-hidden
        />
        <Input
          placeholder="Search users by name or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
        {isFetching ? (
          <Pending className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2" />
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        getRowHref={(row) => `/admin/users/${row.id}`}
        isLoading={isLoading}
        storageKey="admin-users"
        emptyMessage={search ? "No users found" : "No users yet"}
      />
    </div>
  );
}
