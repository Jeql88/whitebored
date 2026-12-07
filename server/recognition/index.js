"use strict";

// Recognition module — the reading-only pipeline that reads the drawing itself
// (handwriting AND diagram structure) with Gemini, replacing the on-demand Google
// Vision OCR path (PRD D1/D2/D5). Public surface:
//
//   const { groupCrops } = require("./recognition");
//   groupCrops(elements)         → structure-first crops (client-side grouping)
//
//   const { createRecognizer } = require("./recognition");
//   const recognizer = createRecognizer({ gemini, userId });
//   await recognizer.recognize(crops)
//       → [ { cropId, segments: [{ text, uncertain }], sourceElementIds, bbox } ]
//
// All Gemini access goes through the central module (slice #1); this module never
// touches the SDK. See recognize.js and grouping.js for the mechanics.
//
// This is the ONLY way the board is read. The old Google Vision OCR route was
// deleted (overhaul slice 22) so a board can never be read two different ways;
// without GEMINI_API_KEY, reading degrades to "not configured".

const { groupCrops } = require("./grouping");
const { createRecognizer, SCHEMA_INSTRUCTION } = require("./recognize");

module.exports = { groupCrops, createRecognizer, SCHEMA_INSTRUCTION };
