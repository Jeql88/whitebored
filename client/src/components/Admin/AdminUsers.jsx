import React, { useEffect, useState, useCallback } from "react";
import { Search, Trash2, CheckCircle, XCircle, ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import { getAdminUsers, deleteAdminUser, verifyAdminUser } from "../../api/admin";
import { formatDistanceToNow } from "date-fns";
import { useNavigate } from "react-router-dom";
import IconButton from "../ui/IconButton";
import TextButton from "../ui/TextButton";
import Modal, { ModalButtons } from "../ui/Modal";
import Skeleton from "../ui/Skeleton";
import { FIELD, cx } from "../ui/styles";

export default function AdminUsers() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    getAdminUsers({ page, limit: 20, search })
      .then(setData)
      .finally(() => setLoading(false));
  }, [page, search]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [search]);

  const handleDelete = async () => {
    await deleteAdminUser(confirmDelete.id);
    setConfirmDelete(null);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-lg font-semibold text-[var(--surface-text)]">Users</h2>
        <div className="relative w-full max-w-xs">
          <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--surface-muted)]" />
          <input
            type="search"
            aria-label="Search users"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or email…"
            className={cx(FIELD, "pl-8")}
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-card border border-[var(--surface-border)]">
        <table className="w-full text-sm">
          <thead className="border-b border-[var(--surface-border)] bg-[var(--surface-bg)]">
            <tr>
              <th className="px-4 py-3 text-left font-semibold text-[var(--surface-muted)]">User</th>
              <th className="hidden sm:table-cell px-4 py-3 text-left font-semibold text-[var(--surface-muted)]">Joined</th>
              <th className="hidden sm:table-cell px-4 py-3 text-center font-semibold text-[var(--surface-muted)]">Verified</th>
              <th className="px-4 py-3 text-center font-semibold text-[var(--surface-muted)]">Boards</th>
              <th className="px-4 py-3 text-right font-semibold text-[var(--surface-muted)]">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--surface-border)] bg-[var(--surface-card)]">
            {loading ? (
              Array.from({ length: 5 }, (_, i) => (
                <tr key={i} role={i === 0 ? "status" : undefined} aria-label={i === 0 ? "Loading users" : undefined}>
                  <td className="px-4 py-3"><Skeleton className="h-3.5 w-32" /><Skeleton className="mt-1.5 h-3 w-44" /></td>
                  <td className="hidden px-4 py-3 sm:table-cell"><Skeleton className="h-3 w-20" /></td>
                  <td className="hidden px-4 py-3 sm:table-cell"><Skeleton className="mx-auto h-4 w-4 rounded-full" /></td>
                  <td className="px-4 py-3"><Skeleton className="mx-auto h-3 w-6" /></td>
                  <td className="px-4 py-3"><Skeleton className="ml-auto h-6 w-14" /></td>
                </tr>
              ))
            ) : !data?.users?.length ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-[var(--surface-muted)]">No users found.</td></tr>
            ) : data.users.map((u) => (
              <tr key={u.id} className="transition-colors duration-(--motion-fast) hover:bg-[var(--surface-hover)]">
                <td className="px-4 py-3">
                  <p className="font-medium text-[var(--surface-text)]">{u.name || "—"}</p>
                  <p className="text-xs text-[var(--surface-muted)]">{u.email}</p>
                </td>
                <td className="hidden sm:table-cell px-4 py-3 text-[var(--surface-muted)]">
                  {u.createdAt ? formatDistanceToNow(new Date(u.createdAt)) + " ago" : "—"}
                </td>
                <td className="hidden sm:table-cell px-4 py-3 text-center">
                  {u.emailVerified
                    ? <CheckCircle size={16} aria-hidden="true" className="mx-auto text-green-500" />
                    : <XCircle size={16} aria-hidden="true" className="mx-auto text-[var(--surface-muted)]" />}
                  <span className="sr-only">{u.emailVerified ? "Verified" : "Not verified"}</span>
                </td>
                <td className="px-4 py-3 text-center">
                  <TextButton
                    aria-label={`View ${u.ownedBoards} boards by ${u.email}`}
                    onClick={() => navigate(`/admin/boards?userId=${encodeURIComponent(u.id)}`)}
                  >
                    {u.ownedBoards}
                  </TextButton>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    {!u.emailVerified && (
                      <IconButton
                        label={`Verify ${u.email}`}
                        size="sm"
                        className="hover:bg-green-50! hover:text-green-600! dark:hover:bg-green-500/10!"
                        onClick={async () => {
                          await verifyAdminUser(u.id);
                          load();
                        }}
                      >
                        <ShieldCheck size={15} />
                      </IconButton>
                    )}
                    <IconButton
                      label={`Delete ${u.email}`}
                      size="sm"
                      className="hover:bg-red-50! hover:text-red-600! dark:hover:bg-red-500/10!"
                      onClick={() => setConfirmDelete(u)}
                    >
                      <Trash2 size={15} />
                    </IconButton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {data && data.pages > 1 && (
        <div className="flex items-center justify-between text-sm text-[var(--surface-muted)]">
          <span>{data.total} users · page {data.page} of {data.pages}</span>
          <div className="flex gap-1">
            <IconButton label="Previous page" variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft size={16} />
            </IconButton>
            <IconButton label="Next page" variant="secondary" size="sm" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight size={16} />
            </IconButton>
          </div>
        </div>
      )}

      {/* Delete confirm modal */}
      {confirmDelete && (
        <Modal title="Delete user?" onClose={() => setConfirmDelete(null)}>
          <p className="mb-4 text-sm text-[var(--surface-muted)]">
            Delete <strong className="text-[var(--surface-text)]">{confirmDelete.email}</strong>? Their boards will remain but show no owner.
          </p>
          <ModalButtons onCancel={() => setConfirmDelete(null)} onConfirm={handleDelete} confirmLabel="Delete" danger />
        </Modal>
      )}
    </div>
  );
}
