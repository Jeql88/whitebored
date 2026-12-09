import React, { useState } from "react";
import PropTypes from "prop-types";
import Flashcards from "./Flashcards";
import MockExam from "./MockExam";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import Button from "../ui/Button";

// StudyView — the full-screen study surface (slice #9, D22/story 41). Studying is NOT
// cramped into a side tab: flashcards and the mock exam open in their own full view.
// This is the presentational shell — PROP-DRIVEN so it's drivable from a test with
// fakes; the route container (StudyRoute) fetches the board's cards and wires grading
// (review() server-side) on top of it.
//
// One data model, two views (story 33): the same `cards` drive both the Flashcards and
// MockExam views; a tab switches between them. Grading flows out through onGrade(card,
// grade) — the SAME seam both child views use — so SM-2 runs in ONE place server-side.
//
// Source selection (story 34, slice 46): the board's cards come in two labelled
// decks that are never mixed: "My notes" (from the board, shown on the board) and
// "Documents" (from document pages, each citing its page). When both have cards the
// source control switches between them; otherwise it names the one there is.
//
// Props (the seam):
//   cards          the board's card collection (controlled by the caller)
//   onGrade        (card, grade) => void   grading (drives SM-2 server-side)
//   onRevealSource (sourceElementIds, card) => void   click-to-highlight on the board
//   onExit         optional; leave the full-screen route back to the board
//   boardName      optional; shown in the header for context
//   documentNames  optional { [docId]: filename }, so document cards cite by name

const VIEWS = { FLASHCARDS: "flashcards", EXAM: "exam" };

const DECK_LABELS = { notes: "My notes", document: "Documents" };
const deckOf = (card) => (card?.deck === "document" ? "document" : "notes");

export default function StudyView({
  cards: allCards = [],
  onGrade,
  onRevealSource,
  onExit,
  boardName,
  documentNames,
}) {
  const [view, setView] = useState(VIEWS.FLASHCARDS);
  const [index, setIndex] = useState(0);
  const [chosenDeck, setChosenDeck] = useState(null);

  const decks = ["notes", "document"].filter((d) => allCards.some((c) => deckOf(c) === d));
  const deck = decks.includes(chosenDeck) ? chosenDeck : decks[0] || "notes";
  const cards = allCards.filter((c) => deckOf(c) === deck);
  const pickDeck = (d) => {
    setChosenDeck(d);
    setIndex(0);
  };

  const atEnd = index >= cards.length - 1;

  return (
    <div className="flex h-screen w-screen flex-col bg-[var(--surface-bg)]">
      <header className="flex items-center justify-between gap-4 border-b border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-3">
        <div className="flex items-center gap-4">
          <Button onClick={onExit}>
            <ArrowLeft size={14} /> Back to board
          </Button>
          {boardName && (
            <span className="text-sm font-medium text-[var(--surface-text)]">
              {boardName}
            </span>
          )}
        </div>

        {/* Two views, one data model (story 33). */}
        <div role="tablist" aria-label="Study view" className="flex gap-1 rounded-lg bg-[var(--surface-bg)] p-1">
          <ViewTab
            id={VIEWS.FLASHCARDS}
            label="Flashcards"
            active={view === VIEWS.FLASHCARDS}
            onSelect={setView}
          />
          <ViewTab
            id={VIEWS.EXAM}
            label="Mock exam"
            active={view === VIEWS.EXAM}
            onSelect={setView}
          />
        </div>

        {/* Source selection (story 34, slice 46): two decks, never mixed. */}
        <div
          role="group"
          aria-label="Source"
          className="flex gap-1 text-xs text-[var(--surface-muted)]"
        >
          {decks.length > 1 ? (
            decks.map((d) => (
              <Button
                key={d}
                size="sm"
                aria-pressed={d === deck}
                onClick={() => pickDeck(d)}
                className={
                  d === deck
                    ? "border-brand-500! bg-brand-50! text-brand-700! dark:bg-brand-600/15! dark:text-brand-300!"
                    : ""
                }
              >
                {DECK_LABELS[d]}
              </Button>
            ))
          ) : (
            <span className="rounded-lg border border-brand-500 bg-brand-50/40 px-3 py-1.5 font-medium text-[var(--surface-text)]">
              {DECK_LABELS[deck]}
            </span>
          )}
        </div>
      </header>

      <main className="flex flex-1 items-stretch justify-center overflow-hidden">
        <div className="flex w-full max-w-2xl flex-col">
          {view === VIEWS.FLASHCARDS ? (
            <div className="flex h-full flex-col">
              <div className="flex-1 overflow-hidden">
                {/* Flashcards is docked (full-view here, not a side sheet). */}
                <div className="mx-auto h-full">
                  <Flashcards
                    cards={cards}
                    index={Math.min(index, Math.max(0, cards.length - 1))}
                    onGrade={onGrade}
                    onRevealSource={onRevealSource}
                    documentNames={documentNames}
                    variant="docked"
                  />
                </div>
              </div>
              {cards.length > 0 && (
                <nav className="flex items-center justify-between border-t border-[var(--surface-border)] px-4 py-3">
                  <Button onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index <= 0}>
                    <ChevronLeft size={14} /> Previous
                  </Button>
                  <Button
                    onClick={() => setIndex((i) => Math.min(cards.length - 1, i + 1))}
                    disabled={atEnd}
                  >
                    Next <ChevronRight size={14} />
                  </Button>
                </nav>
              )}
            </div>
          ) : (
            <MockExam
              cards={cards}
              onGrade={onGrade}
              onRevealSource={onRevealSource}
              variant="docked"
            />
          )}
        </div>
      </main>
    </div>
  );
}

function ViewTab({ id, label, active, onSelect }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={() => onSelect(id)}
      className={
        "rounded-md px-3 py-1.5 text-sm font-medium outline-none transition-colors duration-(--motion-base) ease-(--ease-control) " +
        "focus-visible:ring-2 focus-visible:ring-(--focus-ring) " +
        (active
          ? "bg-[var(--surface-card)] text-[var(--surface-text)] shadow-card"
          : "text-[var(--surface-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--surface-text)]")
      }
    >
      {label}
    </button>
  );
}

StudyView.propTypes = {
  cards: PropTypes.array,
  onGrade: PropTypes.func,
  onRevealSource: PropTypes.func,
  onExit: PropTypes.func,
  boardName: PropTypes.string,
  documentNames: PropTypes.object,
};
