// Where the Google sign-in routes may send the browser afterwards.
//
// /api/oauth/google and /api/oauth/done are reached through links anyone can craft,
// and /done appends a one-time login token (?ott=) to its destination. Left
// unchecked, `?to=https://evil.example` would hand that site a token that signs in
// as the victim. So every destination must be on our own frontend; anything else,
// or anything unreadable, gets the fallback.
function ownFrontend(url, fallback, clientOrigin) {
  if (typeof url !== "string" || url === "") return fallback;
  try {
    const client = new URL(clientOrigin);
    const dest = new URL(url, client);
    if (dest.origin === client.origin) return dest.toString();
  } catch {
    // An unparseable destination, or no frontend origin configured.
  }
  return fallback;
}

module.exports = { ownFrontend };
