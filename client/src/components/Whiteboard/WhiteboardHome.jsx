import React, { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { useLocation } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { useSession } from "../../lib/auth-client";
import {
  getWhiteboards,
  createWhiteboard,
  getActiveBoards,
  searchBoards,
} from "../../api/whiteboard";
import WhiteboardCard, { Modal, ModalButtons } from "./WhiteBoardCard.jsx";
import Button from "../ui/Button";
import Spinner from "../ui/Spinner";
import Skeleton from "../ui/Skeleton";
import { FIELD, cx } from "../ui/styles";
import ThemeToggle from "../ThemeToggle";
import UserMenu from "../UserMenu";

const PAGE_SIZE = 8;

const SORT_OPTIONS = [
  { value: "updatedAt", label: "Last edited" },
  { value: "createdAt", label: "Date created" },
  { value: "name", label: "Name A–Z" },
];

const FILTER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "solo", label: "Solo" },
  { value: "shared", label: "Shared" },
];

export default function WhiteboardHome() {
  const [whiteboards, setWhiteboards] = useState([]);
  const [filteredBoards, setFilteredBoards] = useState([]);
  const [name, setName] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [showPopup, setShowPopup] = useState(false);
  const [createError, setCreateError] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeUsers, setActiveUsers] = useState({}); // boardId -> [{ userId, username }]
  const [sortBy, setSortBy] = useState("updatedAt");
  const [filterBy, setFilterBy] = useState("all");
  const [ownedVisible, setOwnedVisible] = useState(PAGE_SIZE);
  const [sharedVisible, setSharedVisible] = useState(PAGE_SIZE);
  const ownedSentinelRef = useRef(null);
  const sharedSentinelRef = useRef(null);
  const location = useLocation();
  const { data: session } = useSession();
  const currentUserId = session?.user?.id;

  useEffect(() => {
    let alive = true;
    const load = () =>
      getActiveBoards().then(({ users }) => {
        if (alive) setActiveUsers(users);
      });
    load();
    const t = setInterval(load, 15000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  useEffect(() => {
    getWhiteboards()
      .then((data) => {
        const arr = Array.isArray(data) ? data : [];
        setWhiteboards(arr);
        setFilteredBoards(arr);
      })
      .finally(() => setLoading(false));
  }, []);

  // Search now runs server-side (D20): keyword/substring over board name +
  // transcription + typed labels + notes, scoped to accessible boards, reporting
  // which field matched. An empty box shows every loaded board. Debounced; stale
  // responses are discarded so a slow request can't overwrite a newer one.
  useEffect(() => {
    const term = searchTerm.trim();
    if (term === "") {
      setFilteredBoards(whiteboards);
      setOwnedVisible(PAGE_SIZE);
      setSharedVisible(PAGE_SIZE);
      return;
    }
    let alive = true;
    const delay = setTimeout(async () => {
      const { results } = await searchBoards(term);
      if (!alive) return;
      // Join server hits back to the full loaded board objects (cards need
      // editors/thumbnail/etc.), attaching matchedFields for the "which source" hint.
      const matchById = new Map(results.map((r) => [String(r.board._id), r.matchedFields]));
      const hits = whiteboards
        .filter((wb) => matchById.has(String(wb._id)))
        .map((wb) => ({ ...wb, matchedFields: matchById.get(String(wb._id)) }));
      setFilteredBoards(hits);
      setOwnedVisible(PAGE_SIZE);
      setSharedVisible(PAGE_SIZE);
    }, 400);
    return () => {
      alive = false;
      clearTimeout(delay);
    };
  }, [searchTerm, whiteboards]);

  useEffect(() => {
    if (location.state?.refresh) {
      getWhiteboards().then((data) => {
        const arr = Array.isArray(data) ? data : [];
        setWhiteboards(arr);
        setFilteredBoards(arr);
      });
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const sortBoards = useCallback(
    (arr) => {
      return [...arr].sort((a, b) => {
        if (sortBy === "name") return a.name.localeCompare(b.name);
        return new Date(b[sortBy]) - new Date(a[sortBy]);
      });
    },
    [sortBy]
  );

  const ownedBoards = useMemo(() => {
    if (!currentUserId) return [];
    const owned = filteredBoards.filter((wb) => wb.userId === currentUserId);
    const filtered =
      filterBy === "shared"
        ? []
        : filterBy === "solo"
        ? owned.filter((wb) => !wb.editors?.length)
        : owned;
    return sortBoards(filtered);
  }, [filteredBoards, currentUserId, filterBy, sortBoards]);

  const sharedBoards = useMemo(() => {
    if (!currentUserId) return [];
    const shared = filteredBoards.filter((wb) => wb.userId !== currentUserId);
    const filtered = filterBy === "solo" ? [] : shared;
    return sortBoards(filtered);
  }, [filteredBoards, currentUserId, filterBy, sortBoards]);

  // Infinite scroll for owned boards
  useEffect(() => {
    const sentinel = ownedSentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setOwnedVisible((v) => v + PAGE_SIZE);
      },
      { threshold: 0.1 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [ownedBoards.length]);

  // Infinite scroll for shared boards
  useEffect(() => {
    const sentinel = sharedSentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setSharedVisible((v) => v + PAGE_SIZE);
      },
      { threshold: 0.1 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [sharedBoards.length]);

  const handleDelete = (id) => {
    setWhiteboards((prev) => prev.filter((wb) => wb._id !== id));
    setFilteredBoards((prev) => prev.filter((wb) => wb._id !== id));
  };

  const handleRename = (id, newName, updatedAt) => {
    const apply = (list) =>
      [...list]
        .map((wb) => (wb._id === id ? { ...wb, name: newName, updatedAt } : wb))
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    setWhiteboards(apply);
    setFilteredBoards(apply);
  };

  const handleDuplicate = (newBoard) => {
    setWhiteboards((prev) => [newBoard, ...prev]);
    setFilteredBoards((prev) => [newBoard, ...prev]);
  };

  const handleCreate = async () => {
    setCreateError("");
    const res = await createWhiteboard(name);
    if (res._id) {
      setWhiteboards((prev) => [res, ...prev]);
      setName("");
      setShowPopup(false);
    } else {
      setCreateError(res.error || "Could not create whiteboard");
    }
  };

  const sectionEmpty = (text) => (
    <div className="col-span-full mt-6 text-center text-sm text-[var(--surface-muted)]">
      {text}
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--surface-bg)]">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--surface-border)] bg-[var(--surface-card)] px-6 py-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
            W
          </div>
          <h1 className="text-lg font-extrabold tracking-tight text-[var(--surface-text)]">
            Whitebored
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <UserMenu />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {/* Search + sort/filter bar */}
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-md flex-1">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--surface-muted)]"
            />
            <input
              type="search"
              aria-label="Search boards"
              placeholder="Search name, handwriting, labels, notes…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={cx(FIELD, "pl-9")}
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Sort boards"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className={cx(FIELD, "w-auto cursor-pointer")}
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            {/* Filter — a segmented control; the chosen one is pressed */}
            <div
              role="group"
              aria-label="Show boards"
              className="flex h-control items-center gap-0.5 rounded-control border border-[var(--surface-border)] bg-[var(--surface-card)] p-0.5"
            >
              {FILTER_OPTIONS.map((o) => (
                <Button
                  key={o.value}
                  size="sm"
                  variant={filterBy === o.value ? "primary" : "ghost"}
                  aria-pressed={filterBy === o.value}
                  onClick={() => setFilterBy(o.value)}
                >
                  {o.label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {loading && (
          <div role="status" aria-label="Loading your boards">
            <Skeleton className="mb-3 h-4 w-28" />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <div
                  key={i}
                  className="flex h-48 flex-col overflow-hidden rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)]"
                >
                  <Skeleton className="flex-[3] rounded-none!" />
                  <div className="flex flex-1 flex-col justify-center gap-1.5 border-t border-[var(--surface-border)] px-3">
                    <Skeleton className="h-3.5 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!loading && (
          <>
            {/* Owned */}
            <section className="mb-10">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-brand-600">
                Owned by you
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                <Button
                  variant="ghost"
                  onClick={() => setShowPopup(true)}
                  className="h-48! w-full rounded-card! border-2 border-dashed border-[var(--surface-border)] hover:border-brand-500 hover:bg-brand-50/60 hover:text-brand-600 dark:hover:bg-brand-600/10 dark:hover:text-brand-300"
                >
                  <Plus size={20} aria-hidden="true" />
                  Create New
                </Button>
                {ownedBoards.length === 0 && sectionEmpty("No whiteboards yet. Create one!")}
                {ownedBoards.slice(0, ownedVisible).map((wb) => (
                  <WhiteboardCard
                    key={wb._id}
                    whiteboard={wb}
                    onDelete={handleDelete}
                    onRename={handleRename}
                    onDuplicate={handleDuplicate}
                    activeUsers={activeUsers[wb._id]}
                  />
                ))}
              </div>
              {ownedVisible < ownedBoards.length && (
                <div ref={ownedSentinelRef} className="mt-4 flex justify-center py-2">
                  <span className="text-[var(--surface-muted)]"><Spinner size={18} /></span>
                </div>
              )}
            </section>

            {/* Shared */}
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-accent-600">
                Shared with you
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {sharedBoards.length === 0 && sectionEmpty("No shared whiteboards yet.")}
                {sharedBoards.slice(0, sharedVisible).map((wb) => (
                  <WhiteboardCard
                    key={wb._id}
                    whiteboard={wb}
                    onDelete={handleDelete}
                    onRename={handleRename}
                    onDuplicate={handleDuplicate}
                    activeUsers={activeUsers[wb._id]}
                  />
                ))}
              </div>
              {sharedVisible < sharedBoards.length && (
                <div ref={sharedSentinelRef} className="mt-4 flex justify-center py-2">
                  <span className="text-[var(--surface-muted)]"><Spinner size={18} /></span>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Create dialog */}
      {showPopup && (
        <Modal title="Name your whiteboard" onClose={() => setShowPopup(false)}>
          <input
            autoFocus
            aria-label="Board name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            placeholder="e.g. Sprint planning"
            className={cx(FIELD, "mb-3")}
          />
          {createError && (
            <div role="alert" className="mb-3 rounded-control bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              {createError}
            </div>
          )}
          <ModalButtons
            onCancel={() => setShowPopup(false)}
            confirmLabel="Create"
            onConfirm={handleCreate}
          />
        </Modal>
      )}
    </div>
  );
}
