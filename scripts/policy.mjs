const directives = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "connect-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
]

export const CONTENT_POLICY = directives.join('; ')

// The store reads its own app files to pack a chosen subset. Apps stay closed.
export const STORE_CONTENT_POLICY = directives
  .map((directive) => (directive === "connect-src 'none'" ? "connect-src 'self'" : directive))
  .join('; ')

// Chat reaches Tailcat's public DERP map and the relays named there. Other apps stay offline.
export const CHAT_CONTENT_POLICY = directives
  .map((directive) =>
    directive === "connect-src 'none'" ? 'connect-src https://tailcat.dev wss://*.ipn.dev' : directive,
  )
  .join('; ')
