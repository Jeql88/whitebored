import { apiFetch } from "./config";

const WB = "/api/whiteboards";

export function getWhiteboards() {
  return apiFetch(WB);
}

export async function getActiveBoards() {
  const data = await apiFetch(`${WB}/active`);
  return {
    active: Array.isArray(data.active) ? data.active : [],
    users: data.users && typeof data.users === "object" ? data.users : {},
  };
}

// Server-side content search (D20): keyword/substring over board name +
// transcription + typed labels + notes, scoped to boards the user can access.
// Returns [{ board, matchedFields }] so a result can say which source matched.
export async function searchBoards(query, { limit } = {}) {
  const params = new URLSearchParams({ q: query });
  if (limit) params.set("limit", String(limit));
  const data = await apiFetch(`/api/search?${params}`);
  return {
    query: typeof data.query === "string" ? data.query : "",
    results: Array.isArray(data.results) ? data.results : [],
  };
}

export function createWhiteboard(name) {
  return apiFetch(WB, { method: "POST", body: { name } });
}

export function deleteWhiteboard(id) {
  return apiFetch(`${WB}/${id}`, { method: "DELETE" });
}

export async function updateWhiteboard(id, name) {
  const data = await apiFetch(`${WB}/${id}`, { method: "PATCH", body: { name } });
  if (data.error) throw new Error(data.error);
  return data;
}

export function saveThumbnail(id, thumbnail) {
  // Best-effort; thumbnail is non-critical.
  return apiFetch(`${WB}/${id}/thumbnail`, { method: "PUT", body: { thumbnail } });
}

export function getBoardInfo(id) {
  return apiFetch(`${WB}/${id}/info`, { auth: false });
}

export function updateShareSettings(id, settings) {
  return apiFetch(`${WB}/${id}/share`, { method: "PATCH", body: settings });
}

export function duplicateWhiteboard(id) {
  return apiFetch(`${WB}/${id}/duplicate`, { method: "POST" });
}

export async function extractText(id, image) {
  return apiFetch(`${WB}/${id}/ocr`, { method: "POST", body: { image } });
}

export function getComments(whiteboardId) {
  return apiFetch(`${WB}/${whiteboardId}/comments`);
}

export function addComment(whiteboardId, text) {
  return apiFetch(`${WB}/${whiteboardId}/comments`, { method: "POST", body: { text } });
}

export function deleteComment(whiteboardId, commentId) {
  return apiFetch(`${WB}/${whiteboardId}/comments/${commentId}`, { method: "DELETE" });
}

export function getCollaborators(id) {
  return apiFetch(`${WB}/${id}/collaborators`);
}

export function addCollaborator(id, email, role) {
  return apiFetch(`${WB}/${id}/collaborators`, { method: "POST", body: { email, role } });
}

export function removeCollaborator(id, userId) {
  return apiFetch(`${WB}/${id}/collaborators/${userId}`, { method: "DELETE" });
}

export function updateCollaboratorRole(id, userId, role) {
  return apiFetch(`${WB}/${id}/collaborators/${userId}`, { method: "PATCH", body: { role } });
}

// --- Study (slice #9): the board's flashcard/mock-exam cards ---------------------
//
// The full-screen study route reads the board's cards (one data model, two views:
// flashcards + mock exam) and posts a grade back to schedule the card. Cards are the
// server/cards shape ({ id, question, answer, deck, boardId, sourceElementIds,
// reviewState }); grading is applied server-side via SM-2 review() (never client-side).
//
// `deck` scopes the source (story 34): "notes" is the notes-only deck this slice ships;
// "document" and combined decks arrive with the documents/scope slices.

export async function getBoardCards(id, { deck = "notes" } = {}) {
  const params = new URLSearchParams({ deck });
  const data = await apiFetch(`${WB}/${id}/cards?${params}`);
  return {
    cards: Array.isArray(data.cards) ? data.cards : [],
    deck: typeof data.deck === "string" ? data.deck : deck,
    error: data.error,
  };
}

// Post a self-assessed grade (SM-2 quality 0–5) for one card; the server applies
// review() and returns the card's new reviewState. Scheduling is never done client-side.
export function gradeBoardCard(id, cardId, grade, { deck = "notes" } = {}) {
  return apiFetch(`${WB}/${id}/cards/${cardId}/grade`, {
    method: "POST",
    body: { grade, deck },
  });
}

// Generate (or regenerate) a board's card deck from its notes. Regeneration keeps
// a reviewed card's schedule — the server routes it through the shared reconcile
// primitive — so studying progress survives a rebuild.
export function generateBoardCards(id, { deck = "notes", boardElementIds = [] } = {}) {
  return apiFetch(`${WB}/${id}/cards/generate`, {
    method: "POST",
    body: { deck, boardElementIds },
  });
}

// --- Documents (D13) --------------------------------------------------------

export async function getBoardDocuments(id) {
  const data = await apiFetch(`${WB}/${id}/documents`);
  return Array.isArray(data) ? data : [];
}

export function getBoardDocument(id, docId) {
  return apiFetch(`${WB}/${id}/documents/${docId}`);
}

// Upload a document. The caller supplies base64 `data`; for a PDF it also supplies
// `pageTexts` extracted client-side (the server has no PDF infra by design, D13).
export function uploadBoardDocument(id, doc) {
  return apiFetch(`${WB}/${id}/documents`, { method: "POST", body: doc });
}

export function deleteBoardDocument(id, docId) {
  return apiFetch(`${WB}/${id}/documents/${docId}`, { method: "DELETE" });
}

// The raw bytes URL, used by the inline PDF/image viewer (and #page=N deep links).
export function boardDocumentRawUrl(id, docId) {
  return `${WB}/${id}/documents/${docId}/raw`;
}

// --- Study tools: fact-check, coverage, scope (D15/D16/D19) -----------------

// The saved notes, for the read-only Notes tab.
export function getNotes(id) {
  return apiFetch(`${WB}/${id}/notes`);
}

export function getFactCheck(id) {
  return apiFetch(`${WB}/${id}/factcheck`);
}

export function runFactCheck(id) {
  return apiFetch(`${WB}/${id}/factcheck`, { method: "POST", body: {} });
}

// Accept or dismiss one flag. A dismissal persists so the next regeneration does
// not re-raise it.
export function setFactCheckFlagStatus(id, flagId, status) {
  return apiFetch(`${WB}/${id}/factcheck/${flagId}`, { method: "PATCH", body: { status } });
}

export function getCoverage(id) {
  return apiFetch(`${WB}/${id}/coverage`);
}

export function runCoverage(id, { docId } = {}) {
  return apiFetch(`${WB}/${id}/coverage`, { method: "POST", body: { docId } });
}

export function getScope(id) {
  return apiFetch(`${WB}/${id}/scope`);
}

export function saveScope(id, scope) {
  return apiFetch(`${WB}/${id}/scope`, { method: "PUT", body: { scope } });
}

// --- Phase-1 transcription (D3/D4) -----------------------------------------

// Read the board: the client groups + rasterizes crops, the server runs them
// through recognize() and returns the structured artifact the review UI corrects.
export function transcribeBoard(id, crops, { model, elements } = {}) {
  // Reading a busy board is several batched model calls over many images; the
  // default 60s aborts it while it is still working.
  return apiFetch(`${WB}/${id}/transcription`, {
    method: "POST",
    body: { crops, model, elements },
    timeoutMs: 240000,
  });
}

export function getTranscription(id) {
  return apiFetch(`${WB}/${id}/transcription`);
}

// Persist the user's corrections — notes generate from THIS, not the raw read.
export function saveTranscription(id, artifact) {
  return apiFetch(`${WB}/${id}/transcription`, { method: "PUT", body: { artifact } });
}

// The AI models this deployment offers, for the model picker. Driven by the
// server's registry so the list cannot drift from what the backend accepts.
export async function getAiModels() {
  const data = await apiFetch(`${WB}/ai/models`);
  return Array.isArray(data?.models) ? data.models : [];
}

// Does this board need re-reading before the AI can answer about it? Sends the
// element geometry only (no images), so the answer costs a small request rather
// than rasterizing and uploading every crop to find out nothing changed.
export function boardReadStatus(id, elements) {
  return apiFetch(`${WB}/${id}/transcription/status`, {
    method: "POST",
    body: { elements },
  });
}
