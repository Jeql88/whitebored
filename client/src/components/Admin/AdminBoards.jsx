import React, { useEffect, useState, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search, Trash2, ExternalLink, ChevronLeft, ChevronRight, X } from "lucide-react";
import { getAdminBoards, deleteAdminBoard } from "../../api/admin";
import IconButton from "../ui/IconButton";
import Modal, { ModalButtons } from "../ui/Modal";
import Skeleton from "../ui/Skeleton";
import { FIELD, cx } from "../ui/styles";

export default function AdminBoards() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const userFilter = params.get("userId") || "";

  const load = useCallback(() => {
    setLoading(true);
    const q = { page, limit: 20, search };
    if (userFilter) q.userId = userFilter;
    getAdminBoards(q)
      .then(setData)
      .finally(() => setLoading(false));
  }, [page, search, userFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [search, userFilter]);

  const handleDelete = async () => {
    await deleteAdminBoard(confirmDelete.id);
    setConfirmDelete(null);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-[var(--surface-text)]">Boards</h2>
          {userFilter && (
            <span className="inline-flex items-center gap-0.5 rounded-chip bg-brand-50 py-0.5 pl-2.5 pr-0.5 text-xs font-medium text-brand-600 dark:bg-brand-600/15 dark:text-brand-300">
              Filtered by user
              <IconButton label="Clear user filter" size="sm" className="h-5! w-5! rounded-chip!" onClick={() => setParams({})}>
                <X size={12} />
              </IconButton>
            </span>
          )}
        </div>
        <div className="relative w-full max-w-xs">
          <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--surface-muted)]" />
          <input
            type="search"
            aria-label="Search boards"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name…"
            className={cx(FIELD, "pl-8")}
          />
        </div>
      </div>

      {loading ? (
        <div role="status" aria-label="Loading boards" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex h-48 flex-col overflow-hidden rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)]">
              <Skeleton className="flex-[3] rounded-none!" />
              <div className="flex flex-1 flex-col justify-center gap-1.5 border-t border-[var(--surface-border)] px-3">
                <Skeleton className="h-3.5 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : !data?.boards?.length ? (
        <div className="text-sm text-[var(--surface-muted)]">No boards found.</div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {data.boards.map((b) => (
            <div key={b.id} className="group relative flex h-48 flex-col overflow-hidden rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)]">
              {/* Thumbnail */}
              <div className="flex flex-[3] items-center justify-center overflow-hidden bg-white">
                {b.thumbnail ? (
                  <img src={b.thumbnail} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <div className="h-full w-full" style={{ backgroundImage: "radial-gradient(circle, #d1d5db 1px, transparent 1px)", backgroundSize: "16px 16px" }} />
                )}
              </div>
              {/* Footer */}
              <div className="flex flex-1 flex-col justify-center border-t border-[var(--surface-border)] px-3">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-[var(--surface-text)]">{b.name}</span>
                </div>
                <p className="text-xs text-[var(--surface-muted)] truncate">{b.ownerName}</p>
              </div>
              {/* Actions — always visible on mobile, hover-reveal on desktop */}
              <div className="absolute right-2 top-2 flex gap-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                <IconButton
                  label={`Open ${b.name}`}
                  variant="secondary"
                  size="sm"
                  className="bg-[var(--surface-card)]/90 shadow-card hover:text-brand-600!"
                  onClick={() => navigate(`/whiteboard/${b.id}`)}
                >
                  <ExternalLink size={14} />
                </IconButton>
                <IconButton
                  label={`Delete ${b.name}`}
                  variant="secondary"
                  size="sm"
                  className="bg-[var(--surface-card)]/90 shadow-card hover:text-red-600!"
                  onClick={() => setConfirmDelete(b)}
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      )}

      {data && data.pages > 1 && (
        <div className="flex items-center justify-between text-sm text-[var(--surface-muted)]">
          <span>{data.total} boards · page {data.page} of {data.pages}</span>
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

      {confirmDelete && (
        <Modal title="Delete board?" onClose={() => setConfirmDelete(null)}>
          <p className="mb-4 text-sm text-[var(--surface-muted)]">
            Delete <strong className="text-[var(--surface-text)]">{confirmDelete.name}</strong>? This cannot be undone.
          </p>
          <ModalButtons onCancel={() => setConfirmDelete(null)} onConfirm={handleDelete} confirmLabel="Delete" danger />
        </Modal>
      )}
    </div>
  );
}
