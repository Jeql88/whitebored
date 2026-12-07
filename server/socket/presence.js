// Presence (avatars) and live cursors.
//
// Presence is tracked in-memory per board. This is correct for a single
// process (the Render free tier runs one instance); horizontal scaling would
// require a shared store such as the Socket.IO Redis adapter.

const whiteboardUsers = {}; // { [whiteboardId]: [{ userId, username, socketId }] }

// Board ids that currently have at least one distinct user present.
function getActiveBoardIds() {
  const ids = [];
  for (const [boardId, users] of Object.entries(whiteboardUsers)) {
    const distinct = new Set(users.map((u) => u.userId));
    if (distinct.size > 0) ids.push(boardId);
  }
  return ids;
}

// Map of active boardId -> distinct present users [{ userId, username }].
// Powers the dashboard cards' presence avatars. Deduped by userId so multi-tab
// users count once.
function getActiveBoardUsers() {
  const map = {};
  for (const [boardId, users] of Object.entries(whiteboardUsers)) {
    const byUser = new Map();
    for (const u of users) {
      if (!byUser.has(u.userId)) byUser.set(u.userId, { userId: u.userId, username: u.username });
    }
    if (byUser.size > 0) map[boardId] = Array.from(byUser.values());
  }
  return map;
}

// Free all in-memory state for a board (called when it's deleted, and as part
// of empty-room cleanup). Also clears the scene merge lock.
function clearBoardState(whiteboardId) {
  delete whiteboardUsers[whiteboardId];
  try {
    require("./scene").clearBoardLock(whiteboardId);
  } catch {
    /* scene module may not expose it in some contexts */
  }
}

// Remove a socket from one board's presence list and notify the room. Shared by
// the explicit `leaveWhiteboard` event and the `disconnect` cleanup so both
// paths behave identically. Returns true if the presence list actually changed.
function removeSocketFromBoard(io, socket, whiteboardId) {
  const users = whiteboardUsers[whiteboardId];
  if (!users) return false;
  const before = users.length;
  whiteboardUsers[whiteboardId] = users.filter((u) => u.socketId !== socket.id);
  const changed = whiteboardUsers[whiteboardId].length !== before;
  if (changed) {
    io.to(whiteboardId).emit("whiteboardUsers", whiteboardUsers[whiteboardId]);
    // Tell remaining peers to drop this user's cursor.
    io.to(whiteboardId).emit("cursorLeave", { socketId: socket.id });
  }
  if (whiteboardUsers[whiteboardId].length === 0) {
    delete whiteboardUsers[whiteboardId];
  }
  return changed;
}

function registerPresenceHandlers(io, socket) {
  // Announce / refresh this user's presence on a board. Dedupe by userId so a
  // user who reconnects or opens multiple tabs shows as ONE avatar (keep the
  // latest socket). Guests get a per-socket id so they remain distinct.
  socket.on("presence", ({ whiteboardId, userId, username }) => {
    if (!whiteboardId || typeof whiteboardId !== "string") return;
    if (!socket.rooms.has(whiteboardId)) return; // must have joined first
    const uid = String(socket.user?.userId || socket.id).slice(0, 64);
    const name = String(socket.user?.username || "Guest").slice(0, 60);
    if (!whiteboardUsers[whiteboardId]) whiteboardUsers[whiteboardId] = [];
    whiteboardUsers[whiteboardId] = whiteboardUsers[whiteboardId].filter(
      (u) => u.socketId !== socket.id && u.userId !== uid
    );
    whiteboardUsers[whiteboardId].push({ userId: uid, username: name, socketId: socket.id });
    io.to(whiteboardId).emit("whiteboardUsers", whiteboardUsers[whiteboardId]);
  });

  // Explicit leave (client navigates away / hides the tab) — remove this user's
  // avatar immediately so peers don't wait for the ping timeout to notice.
  socket.on("leaveWhiteboard", (whiteboardId) => {
    if (!whiteboardId || typeof whiteboardId !== "string") return;
    removeSocketFromBoard(io, socket, whiteboardId);
  });

  // Live cursor — high-frequency, never persisted, never echoed to sender.
  // Server-side throttle: re-broadcast at most once per 50ms per socket regardless
  // of how fast the client sends. Client already throttles but can't be trusted.
  let lastCursor = 0;
  socket.on("cursorUpdate", (payload) => {
    if (!payload?.whiteboardId) return;
    if (!socket.rooms.has(payload.whiteboardId)) return;
    const now = Date.now();
    if (now - lastCursor < 50) return;
    lastCursor = now;
    socket.to(payload.whiteboardId).emit("cursorUpdate", payload);
  });

  // Clean up presence + notify collaborators on disconnect.
  socket.on("disconnect", () => {
    // Snapshot board ids first — removeSocketFromBoard can delete entries.
    for (const whiteboardId of Object.keys(whiteboardUsers)) {
      removeSocketFromBoard(io, socket, whiteboardId);
    }

    // Free board state once the board's room is truly empty. Room membership
    // (not the presence list) is the authoritative "anyone left?" signal — a
    // socket may join without ever sending a presence event.
    const boardId = socket.whiteboardId;
    if (boardId) {
      // The disconnecting socket is removed from the room by the time
      // 'disconnect' fires, so a missing/zero room means nobody remains.
      const room = io.sockets.adapter.rooms.get(boardId);
      if (!room || room.size === 0) {
        clearBoardState(boardId);
      }
    }
  });
}

module.exports = {
  registerPresenceHandlers,
  getActiveBoardIds,
  getActiveBoardUsers,
  clearBoardState,
  whiteboardUsers,
};
