// API + Socket.IO server.
//
// One Node process = Express REST (/api/*) + Socket.IO (/socket.io).
// Static frontend is served separately from Vercel.

const http = require("http");
const express = require("express");
const cors = require("cors");
const { Server } = require("socket.io");
const { toNodeHandler } = require("better-auth/node");

const compression = require("compression");
const config = require("./config");
const { connectDB, getCollections, client } = require("./db");
const { initSocket } = require("./socket");
const { auth } = require("./auth");
const { ownFrontend } = require("./oauthRedirect");
const whiteboardRoutes = require("./routes/whiteboards");
const documentRoutes = require("./routes/documents");
const cardRoutes = require("./routes/cards");
const studyRoutes = require("./routes/study");
const transcriptionRoutes = require("./routes/transcription");
const adminRoutes = require("./routes/admin");
const searchRoutes = require("./routes/search");
const spaceRoutes = require("./routes/spaces");

const app = express();
// Railway terminates TLS at a proxy; trust it so req.ip reflects the real client
// (needed for rate limiting to key per-user, not per-proxy).
app.set("trust proxy", 1);
const server = http.createServer(app);

// Build the set of allowed origins. Strip trailing slashes so the cors()
// exact-match check doesn't fail on "https://foo.com/" vs "https://foo.com".
const allowedOrigins = [
  config.CLIENT_ORIGIN,
  "http://localhost:5173",
  "http://localhost:4000",
].filter(Boolean).map(o => o.replace(/\/$/, ""));

function corsOriginFn(origin, callback) {
  // Same-origin requests (e.g. curl, server-to-server) have no Origin header.
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  callback(new Error(`CORS: origin not allowed — ${origin}`));
}

const io = new Server(server, {
  cors: { origin: corsOriginFn, credentials: true, methods: ["GET", "POST", "PATCH", "DELETE"] },
  maxHttpBufferSize: 1e7, // 10 MB
  // Detect ungraceful disconnects (mobile backgrounding, tab crash) faster so a
  // departed user's presence avatar is reaped within ~18s instead of ~45s when
  // the explicit `leaveWhiteboard` signal doesn't fire.
  pingInterval: 10000,
  pingTimeout: 8000,
});

app.use(cors({ origin: corsOriginFn, credentials: true }));
app.use(compression());

// BetterAuth handler must come BEFORE express.json() — it reads the raw body itself.
app.all("/api/auth/*splat", toNodeHandler(auth));

// GET /api/oauth/google — browser navigates here directly (first-party to Render)
// so the state cookie is set on onrender.com, not via cross-origin fetch.
// callbackURL points to /api/oauth/done on this server so we can generate an OTT
// after BetterAuth sets the session, then redirect to Vercel with ?ott=.
app.get("/api/oauth/google", async (req, res) => {
  const finalCallbackURL = ownFrontend(req.query.callbackURL, config.CLIENT_ORIGIN + "/whiteboards", config.CLIENT_ORIGIN);
  const errorCallbackURL = ownFrontend(req.query.errorCallbackURL, config.CLIENT_ORIGIN + "/login", config.CLIENT_ORIGIN);
  const doneURL = `${config.BETTER_AUTH_URL}/api/oauth/done?to=${encodeURIComponent(finalCallbackURL)}&err=${encodeURIComponent(errorCallbackURL)}`;
  try {
    const result = await auth.api.signInSocial({
      body: { provider: "google", callbackURL: doneURL, errorCallbackURL },
      headers: new Headers({ "Content-Type": "application/json" }),
      asResponse: true,
    });
    // Forward state cookie to browser (first-party — this IS onrender.com).
    const cookies = result.headers.getSetCookie?.() || [];
    if (cookies.length) res.setHeader("Set-Cookie", cookies);
    const body = await result.json();
    if (body?.url) return res.redirect(body.url);
    res.redirect(errorCallbackURL);
  } catch (err) {
    console.error("[oauth/google]", err.message);
    res.redirect(errorCallbackURL);
  }
});

// GET /api/oauth/done — BetterAuth redirects here after completing OAuth.
// The browser arrives with a valid session cookie on onrender.com.
// We generate a one-time-token and redirect to Vercel with ?ott= so the
// frontend can exchange it for a session without needing the cross-origin cookie.
app.get("/api/oauth/done", async (req, res) => {
  // Checked again here: anyone can call /done directly and skip /google's check.
  const to = ownFrontend(req.query.to, config.CLIENT_ORIGIN + "/whiteboards", config.CLIENT_ORIGIN);
  const err = ownFrontend(req.query.err, config.CLIENT_ORIGIN + "/login", config.CLIENT_ORIGIN);
  try {
    const headers = new Headers({ cookie: req.headers.cookie || "" });
    const ottResult = await auth.api.generateOneTimeToken({ headers, asResponse: true });
    const body = await ottResult.json();
    const ott = body?.token;
    const dest = new URL(to);
    if (ott) dest.searchParams.set("ott", ott);
    res.redirect(dest.toString());
  } catch (e) {
    console.error("[oauth/done]", e.message);
    res.redirect(err);
  }
});

// A board read posts one rasterized image per crop, and a busy board has well
// over a hundred; 10mb rejected those outright.
app.use(express.json({ limit: "50mb" }));

// Google Search Console ownership file for this Render URL. It needs to stay so the
// site stays verified (used to request Safe Browsing reviews). Not a secret.
app.get("/googlee2ece96ae14794b3.html", (req, res) => {
  res.type("html").send("google-site-verification: googlee2ece96ae14794b3.html");
});

// Liveness probe — returns 503 if DB is unreachable.
app.get("/healthz", async (req, res) => {
  try {
    await client.db().admin().command({ ping: 1 }, { timeoutMS: 2000 });
    res.sendStatus(200);
  } catch {
    res.sendStatus(503);
  }
});

// Which optional integrations this instance actually has configured. Reports
// BOOLEANS and model names only — never key material — so a deployed instance can
// be diagnosed without shell access. Without this, "the key is set" and "the app
// can see the key" are indistinguishable from the outside, which is exactly the
// confusion that makes a missing env var so slow to track down.
app.get("/healthz/config", (req, res) => {
  res.json({
    env: config.NODE_ENV,
    gemini: {
      // The single check every AI route gates on (createGeminiFromConfig returns
      // null when this is falsy, which is what produces "not configured").
      keyConfigured: Boolean(config.GEMINI_API_KEY),
      // Which of the three sources supplied the key, so a fix can be confirmed
      // without guessing which one Render honoured.
      keySource: process.env.GEMINI_API_KEY
        ? "env:GEMINI_API_KEY"
        : process.env.GOOGLE_GEMINI_KEY
          ? "env:GOOGLE_GEMINI_KEY"
          : config.GEMINI_API_KEY
            ? "secret-file"
            : "none",
      keyLength: (config.GEMINI_API_KEY || "").length,
      model: config.GEMINI_MODEL,
      embedModel: config.GEMINI_EMBED_MODEL,
    },
    // Which commit is actually serving. "Is my fix deployed?" has cost several
    // debugging rounds already; Render exposes the sha it built from.
    build:
      process.env.RENDER_GIT_COMMIT?.slice(0, 7) ||
      process.env.GIT_COMMIT?.slice(0, 7) ||
      "unknown",
    // Names of every GEMINI_* variable actually present in this process. If the
    // dashboard shows a row but this list omits it, the value was never saved —
    // which distinguishes a dashboard problem from an application one.
    // Where a mounted secret file would actually be, so a wrong assumed path is
    // visible rather than guessed at. Lists directory contents only — never file
    // contents — so nothing secret is exposed.
    secretFileProbe: (() => {
      const fs = require("fs");
      const path = require("path");
      const out = {};
      for (const dir of ["/etc/secrets", process.cwd()]) {
        try {
          out[dir] = fs.readdirSync(dir).filter((f) => !f.startsWith("."));
        } catch (err) {
          out[dir] = `unreadable: ${err.code}`;
        }
      }
      out.cwd = process.cwd();
      return out;
    })(),
    geminiEnvVarsPresent: Object.keys(process.env)
      .filter((k) => k.startsWith("GEMINI") || k.startsWith("GOOGLE"))
      .map((k) => `${k}:${(process.env[k] || "").length}`),
  });
});

// REST API.
app.use("/api/admin", adminRoutes());
app.use("/api/whiteboards", whiteboardRoutes(io));
app.use("/api/whiteboards", documentRoutes());
app.use("/api/whiteboards", cardRoutes());
app.use("/api/whiteboards", studyRoutes());
app.use("/api/whiteboards", transcriptionRoutes());
app.use("/api/search", searchRoutes());
app.use("/api/spaces", spaceRoutes());

// Catch-all error handler — prevents unhandled Express errors from leaking stack traces.
app.use((err, req, res, next) => {
  console.error("[error]", err.message);
  if (!res.headersSent) res.status(500).json({ error: "Internal server error" });
});

initSocket(io);

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error("[startup] Failed to connect to MongoDB:", err.message);
    process.exit(1);
  }
  server.listen(config.PORT, () => {
    console.log(
      `[startup] Whiteboard monolith listening on port ${config.PORT} (${config.NODE_ENV})`
    );
  });
}

start();

function shutdown(signal) {
  console.log(`[shutdown] ${signal} — draining connections...`);
  const fallback = setTimeout(() => process.exit(0), 8000).unref();
  server.close(() => {
    io.close(() => {
      client.close().finally(() => {
        clearTimeout(fallback);
        process.exit(0);
      });
    });
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT",  () => shutdown("SIGINT"));
