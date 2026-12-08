// What a typed chat error says (overhaul slice 36). The server sends a code, and a
// daily limit also sends when it resets; the words, and the reset time in the
// user's own timezone, are decided here.
//
//   errorMessage({ code: "limit", resetsAt: "2026-12-10T00:00:00.000Z" })
//     -> "Daily AI limit reached — resets at 12:00 AM."

export function resetTime(resetsAt) {
  const at = new Date(resetsAt);
  if (!resetsAt || Number.isNaN(at.getTime())) return null;
  return at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function errorMessage({ code, resetsAt } = {}) {
  switch (code) {
    case "limit": {
      const time = resetTime(resetsAt);
      return time
        ? `Daily AI limit reached — resets at ${time}.`
        : "Daily AI limit reached — it resets tomorrow.";
    }
    case "busy":
      return "All models are busy right now. Try again in a moment.";
    case "read_failed":
      return "I couldn't read your board. Your previous reading is still in use.";
    case "forbidden":
      return "You don't have access to this board.";
    default:
      return "Something went wrong.";
  }
}
