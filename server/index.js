// DEAD CODE — NEUTRALIZED (backend audit, 2026-12-28).
//
// This Express/Anthropic proxy is NOT deployed (vercel.json builds only
// client/) and the client never calls it; summaries are local rule-based
// (client/src/lib/ai/providers/local.js). The old implementation exposed
// an unauthenticated POST /ai/summary with open CORS that spent the
// owner's Anthropic key, so it must not be run as-is.
//
// The file is stubbed rather than deleted because the current push path
// cannot push deletions. Owner: delete server/ entirely with a normal
// git client when convenient.
console.error('server/ is legacy dead code and must not be run. See README.md.')
process.exit(1)
