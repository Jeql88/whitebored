import { useState } from "react";
import { Link2, Check, X, UserPlus } from "lucide-react";
import { addCollaborator, removeCollaborator, updateCollaboratorRole } from "../../api/whiteboard";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import SegmentedControl from "../ui/SegmentedControl";
import { FIELD, cx } from "../ui/styles";

const ROLES = ["editor", "viewer"];
const ROLE_LABEL = { editor: "Editor", viewer: "Viewer" };

function Avatar({ name }) {
  const initials = name
    ? name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase()
    : "?";
  const hue = [...(name || "")].reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
  return (
    <div
      className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-2xs font-semibold text-white"
      style={{ background: `hsl(${hue},55%,48%)` }}
    >
      {initials}
    </div>
  );
}

// The share panel's content. It sits in a Radix Popover anchored to Share
// (EditorToolbar, slice 39), which positions it, keeps it on screen, and closes it
// on Escape or an outside click.
export default function SharePanel({
  whiteboardId,
  shareMode,
  shareAccess,
  boardCollaborators,
  setBoardCollaborators,
  isOwner,
  ownerName,
  currentUserId,
  onShareModeChange,
  onShareAccessChange,
  onClose,
  onCopyLink,
  copied,
}) {
  const [addEmail, setAddEmail] = useState("");
  const [addRole, setAddRole] = useState("editor");
  const [addError, setAddError] = useState("");
  const [addLoading, setAddLoading] = useState(false);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!addEmail.trim()) return;
    setAddLoading(true);
    setAddError("");
    const data = await addCollaborator(whiteboardId, addEmail.trim(), addRole);
    setAddLoading(false);
    if (data.error) {
      setAddError(data.error);
      return;
    }
    if (!data.userId) return;
    setBoardCollaborators((prev) => [...prev, data]);
    setAddEmail("");
  };

  const handleRemove = async (userId) => {
    const data = await removeCollaborator(whiteboardId, userId);
    if (!data.error) {
      setBoardCollaborators((prev) => prev.filter((c) => c.userId !== userId));
    }
  };

  const handleRoleChange = async (userId, role) => {
    const prev = boardCollaborators.find((c) => c.userId === userId)?.role;
    setBoardCollaborators((cs) => cs.map((c) => (c.userId === userId ? { ...c, role } : c)));
    const data = await updateCollaboratorRole(whiteboardId, userId, role);
    if (data.error) {
      setBoardCollaborators((cs) => cs.map((c) => (c.userId === userId ? { ...c, role: prev } : c)));
    }
  };

  const restricted = shareAccess === "auth";
  const explicitCollabs = boardCollaborators.filter(
    (c) => c.role !== "visitor" && (!isOwner || c.userId !== currentUserId)
  );
  const visitors = boardCollaborators.filter(
    (c) => c.role === "visitor" && (!isOwner || c.userId !== currentUserId)
  );

  const sectionLabel = "mb-1.5 text-xs font-medium text-[var(--surface-muted)]";

  return (
    <div>
      {/* Header */}
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold text-[var(--surface-text)]">Share board</p>
        <IconButton label="Close" size="sm" onClick={onClose}>
          <X size={14} />
        </IconButton>
      </div>

      {/* Add people — owner only */}
      {isOwner && (
        <form onSubmit={handleAdd} className="mb-4">
          <p className={sectionLabel}>Add people</p>
          <div className="flex gap-1.5">
            <input
              type="email"
              value={addEmail}
              onChange={(e) => { setAddEmail(e.target.value); setAddError(""); }}
              aria-label="Email address to invite"
              placeholder="Email address"
              className={cx(FIELD, "h-control-sm! min-w-0 flex-1 bg-transparent! px-2.5! text-xs!")}
            />
            <select
              aria-label="Role for the person you invite"
              value={addRole}
              onChange={(e) => setAddRole(e.target.value)}
              className={cx(FIELD, "h-control-sm! w-auto! shrink-0 cursor-pointer px-1.5! text-xs!")}
            >
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={addLoading}
              disabled={!addEmail.trim()}
            >
              <UserPlus size={12} aria-hidden="true" />
              Invite
            </Button>
          </div>
          {addError && (
            <p className="mt-1 text-xs text-red-500">{addError}</p>
          )}
        </form>
      )}

      {/* People with access */}
      <div className="mb-4">
        <p className={sectionLabel}>People with access</p>
        <ul className="space-y-1.5">
          {/* Owner row */}
          <li className="flex items-center gap-2">
            <Avatar name={ownerName} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[var(--surface-text)]">{ownerName}</p>
            </div>
            <span className="text-xs text-[var(--surface-muted)]">Owner</span>
          </li>

          {/* Explicit collaborator rows (editor / viewer) */}
          {explicitCollabs.map((c) => (
            <li key={c.userId} className="flex items-center gap-2">
              <Avatar name={c.name || c.email} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-[var(--surface-text)]">{c.name || c.email}</p>
                {c.name && c.email && (
                  <p className="truncate text-2xs text-[var(--surface-muted)]">{c.email}</p>
                )}
              </div>
              {isOwner ? (
                <>
                  <select
                    aria-label={`Role for ${c.name || c.email}`}
                    value={c.role}
                    onChange={(e) => handleRoleChange(c.userId, e.target.value)}
                    className={cx(FIELD, "h-6! w-auto! shrink-0 cursor-pointer px-1! text-xs!")}
                  >
                    {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                  <IconButton
                    label="Remove"
                    size="sm"
                    onClick={() => handleRemove(c.userId)}
                    className="hover:text-red-500!"
                  >
                    <X size={13} />
                  </IconButton>
                </>
              ) : (
                <>
                  <span className="text-xs text-[var(--surface-muted)]">{ROLE_LABEL[c.role]}</span>
                  {c.userId === currentUserId && (
                    <IconButton
                      label="Leave"
                      size="sm"
                      onClick={() => handleRemove(c.userId)}
                      className="hover:text-red-500!"
                    >
                      <X size={13} />
                    </IconButton>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* Visited via link — owner sees all, read-only (no remove: they can just rejoin) */}
      {isOwner && visitors.length > 0 && (
        <div className="mb-4">
          <p className={sectionLabel}>Visited via link</p>
          <ul className="space-y-1.5">
            {visitors.map((v) => {
              const sub = v.email && v.name && v.name !== v.email ? v.email : null;
              return (
                <li key={v.userId} className="flex items-center gap-2">
                  <Avatar name={v.name || v.email} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-[var(--surface-text)]">{v.name || v.email || "Unknown"}</p>
                    {sub && <p className="truncate text-2xs text-[var(--surface-muted)]">{sub}</p>}
                  </div>
                  <span className="flex-shrink-0 text-xs text-[var(--surface-muted)]">Visitor</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* General access */}
      <div className="mb-4">
        <p className={sectionLabel}>General access</p>
        <div className="flex flex-col gap-2">
          <SegmentedControl
            label="Who can open the board"
            options={[
              { value: "anyone", label: "Anyone with link" },
              { value: "auth", label: "Restricted" },
            ]}
            value={restricted ? "auth" : "anyone"}
            onChange={onShareAccessChange}
            disabled={!isOwner}
            className="w-full"
          />
          {/* What guests can do — locked while access is restricted */}
          <SegmentedControl
            label="What people with the link can do"
            options={[
              { value: "edit", label: "Editor" },
              { value: "view", label: "Viewer" },
            ]}
            value={shareMode}
            onChange={onShareModeChange}
            disabled={!isOwner || restricted}
            className="w-full"
          />
          {!isOwner && (
            <p className="text-2xs text-[var(--surface-muted)]">Only the board owner can change these settings.</p>
          )}
        </div>
      </div>

      {/* Copy link */}
      <Button variant="primary" onClick={onCopyLink} className="w-full">
        {copied ? <Check size={14} className="text-green-300" aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
        {copied ? "Link copied!" : "Copy share link"}
      </Button>
    </div>
  );
}
