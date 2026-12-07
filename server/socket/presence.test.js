const test = require("node:test");
const assert = require("node:assert/strict");
const { registerPresenceHandlers, whiteboardUsers } = require("./presence");

// A fake socket/io pair: records emits, fires inbound events by hand.
function harness({ id = "s1", rooms = ["b1"], user = { userId: "u1", username: "Ann" } } = {}) {
  const handlers = {};
  const ioEmits = [];
  const socketEmits = [];
  const io = {
    to: (room) => ({ emit: (ev, p) => ioEmits.push({ room, ev, p }) }),
    sockets: { adapter: { rooms: new Map() } },
  };
  const socket = {
    id,
    user,
    rooms: new Set(rooms),
    on: (ev, fn) => { handlers[ev] = fn; },
    emit: (ev, p) => socketEmits.push({ ev, p }),
    to: () => ({ emit: () => {} }),
  };
  registerPresenceHandlers(io, socket);
  return { handlers, ioEmits, socketEmits };
}

test("a chatMessage from a client is ignored", () => {
  const h = harness();
  h.handlers.chatMessage?.({ whiteboardId: "b1", text: "hello" });
  assert.equal(h.ioEmits.filter((e) => e.ev === "chatMessage").length, 0);
});

test("no Room chat history is served, even if a client asks", () => {
  const h = harness();
  h.handlers.chatMessage?.({ whiteboardId: "b1", text: "hello" });
  h.handlers.requestChatHistory?.("b1");
  assert.equal(h.socketEmits.filter((e) => e.ev === "chatHistory").length, 0);
});

test("presence still announces the user to the room", () => {
  const h = harness();
  h.handlers.presence({ whiteboardId: "b1" });
  const e = h.ioEmits.find((x) => x.ev === "whiteboardUsers");
  assert.equal(e.p[0].username, "Ann");
  delete whiteboardUsers.b1;
});
