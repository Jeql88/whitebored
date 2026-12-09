import React, { useEffect, useState } from "react";
import { X, Trash2, Send } from "lucide-react";
import { getComments, addComment, deleteComment } from "../../api/whiteboard";
import IconButton from "../ui/IconButton";
import { FIELD, cx } from "../ui/styles";

export default function CommentsSidebar({
  whiteboardId,
  socket,
  open,
  onClose,
  currentUserId,
}) {
  const [comments, setComments] = useState([]);
  const [input, setInput] = useState("");

  useEffect(() => {
    if (open) getComments(whiteboardId).then((c) => setComments(Array.isArray(c) ? c : []));
  }, [open, whiteboardId]);

  useEffect(() => {
    if (!socket) return;
    const handleNew = (comment) => setComments((prev) => [...prev, comment]);
    const handleDelete = ({ _id }) =>
      setComments((prev) => prev.filter((c) => String(c._id) !== String(_id)));
    socket.on("newComment", handleNew);
    socket.on("deleteComment", handleDelete);
    return () => {
      socket.off("newComment", handleNew);
      socket.off("deleteComment", handleDelete);
    };
  }, [socket]);

  const [adding, setAdding] = useState(false);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!input.trim() || adding) return;
    setAdding(true);
    const res = await addComment(whiteboardId, input);
    setAdding(false);
    if (res?.error) return; // keep input so the user can retry
    setInput("");
  };

  const handleDelete = async (id) => {
    const res = await deleteComment(whiteboardId, id);
    // The server broadcasts deleteComment on success; if it errored, the
    // comment simply stays. (No optimistic removal to undo.)
    if (res?.error) console.warn("[comments] delete failed:", res.error);
  };

  return (
    <div className="absolute right-0 top-0 z-30 flex h-full w-80 flex-col border-l border-[var(--surface-border)] bg-[var(--surface-card)] shadow-popover">
      <div className="flex items-center justify-between border-b border-[var(--surface-border)] px-4 py-3">
        <span className="font-semibold text-[var(--surface-text)]">Comments</span>
        <IconButton label="Close comments" size="sm" onClick={onClose}>
          <X size={16} />
        </IconButton>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {comments.length === 0 && (
          <p className="text-center text-sm text-[var(--surface-muted)]">
            No comments yet.
          </p>
        )}
        {comments.map((c) => (
          <div
            key={c._id}
            className="rounded-control border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--surface-text)]">
                {c.userName || "Anonymous"}
              </span>
              {c.userId === currentUserId && (
                <IconButton
                  label="Delete comment"
                  size="sm"
                  onClick={() => handleDelete(c._id)}
                  className="hover:text-red-600!"
                >
                  <Trash2 size={14} />
                </IconButton>
              )}
            </div>
            <p className="mt-1 text-sm text-[var(--surface-text)]">{c.text}</p>
            <p className="mt-1 text-caption text-[var(--surface-muted)]">
              {new Date(c.createdAt).toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      <form
        onSubmit={handleAdd}
        className="flex gap-2 border-t border-[var(--surface-border)] p-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          aria-label="Add a comment"
          placeholder="Add a comment…"
          className={cx(FIELD, "min-w-0 flex-1 bg-transparent!")}
        />
        <IconButton label="Send comment" type="submit" variant="primary" loading={adding} side="top">
          <Send size={16} />
        </IconButton>
      </form>
    </div>
  );
}
