"use strict";

// What a chat message is asking for, decided WITHOUT a model call.
//
// Only what is exact is decided here: slash commands (discoverable — the input lists
// them — and unambiguous) and telling chat what to work from. Everything else is
// "answer", and goes to the model, which either answers or calls one of the chat
// tools (overhaul slice 34). Prose such as "turn this into notes" is the model's to
// read; the regex guesses that used to do it are gone.

const COMMANDS = [
  {
    name: "/generate-notes",
    action: "notes",
    hint: "Turn your board into clean notes",
  },
  {
    name: "/generate-flashcards",
    action: "cards",
    hint: "Make flashcards to study from",
  },
  {
    name: "/read-board",
    action: "read",
    hint: "Re-read the board now",
  },
];

const BY_NAME = new Map(COMMANDS.map((c) => [c.name, c]));

// Telling chat what to work from ("just use lecture 3", "only the board"). It is
// anchored at the START of the message and needs a scoping verb, so a question
// that merely mentions a document — or "use the formula" — stays a question.
const SCOPE =
  /^\s*(please\s+)?(?:(?:just|only)\s+(?:use|work from|from|the board|my board)\b|use\s+(?:just|only)\b|use\s+(?:the|my)\s+(?:board|whiteboard|documents?|docs?)\b|use\s+all\s+(?:the\s+|my\s+)?(?:documents?|docs?|files?)\b|work\s+(?:only\s+)?from\b|stick\s+to\b)/i;

// Resolve a message to { action, argument }. `action` is one of
// "notes" | "cards" | "read" | "scope" | "unknown" | "answer" — never null: anything
// not exact is "answer", for the model to answer or act on.
function parseCommand(message) {
  const text = String(message || "").trim();
  if (!text) return { action: "answer", argument: "" };

  // An explicit slash command wins outright — it is unambiguous by construction.
  const slash = text.match(/^(\/[a-z-]+)\s*(.*)$/is);
  if (slash) {
    const cmd = BY_NAME.get(slash[1].toLowerCase());
    // An unknown slash command is NOT silently answered as prose: the user meant
    // to invoke something, and guessing would hide the typo.
    if (!cmd) return { action: "unknown", argument: text, attempted: slash[1] };
    return { action: cmd.action, argument: slash[2].trim() };
  }

  if (SCOPE.test(text)) return { action: "scope", argument: text };

  return { action: "answer", argument: text };
}

module.exports = { parseCommand, COMMANDS };
