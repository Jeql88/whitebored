"use strict";

// The one shape a stopped request takes (overhaul slice 32), shared by the real
// client and the test stub so the central module sees the same thing from both.
// The SDK rejects an aborted stream with a DOMException named "AbortError" (or an
// error wrapping one); the real client normalises that to this.

function abortError() {
  const err = new Error("The request was stopped");
  err.name = "AbortError";
  err.aborted = true;
  return err;
}

function isAbort(err) {
  return Boolean(err && (err.aborted === true || err.name === "AbortError"));
}

module.exports = { abortError, isAbort };
