// Content-Security-Policy — deliberately NOT nonce-based. Next.js's App
// Router always emits one inline <script> per page (the RSC hydration
// payload, self.__next_f.push(...)) and this codebase has 59+ files using
// React's inline `style={{...}}` prop (Tailwind for dynamic values like
// progress-bar widths) — neither is expressible without 'unsafe-inline' on
// script-src/style-src short of a real nonce-threading refactor (which needs
// touching middleware.ts's matcher, which currently deliberately EXCLUDES
// /login and /verify from running at all — see middleware.ts). 'unsafe-inline'
// here is a known, accepted trade-off, not an oversight: default-src 'self'
// still blocks loading any script/style/image from an attacker-controlled
// external origin, which is the main thing CSP buys you against XSS anyway.
//
// Origins allowed are all 'self' — verified against how this app actually
// talks to its dependencies:
//   - Keycloak SSO: login/callback is a full top-level browser navigation
//     (next-auth's signIn() does a same-origin fetch to get the redirect
//     URL, then `window.location.href = url` — see lib/auth.ts and
//     next-auth/react's signIn implementation). Top-level navigations are
//     NOT restricted by connect-src/form-action/frame-src, so Keycloak's
//     origin (localhost:8081) does not need to appear anywhere in this CSP.
//   - MinIO file storage: documents/slides/thumbnails/subtitles still go
//     through /api/content-files/*/download|thumbnail|subtitle (streamed by
//     the backend, same-origin from the browser's perspective). VIDEO is the
//     one exception — see MINIO_ORIGIN below.
//   - Video preview: the 2026-08 "Architecture fix" in
//     app/(app)/learning/[id]/page.tsx moved video playback from
//     fetch-blob-then-`URL.createObjectURL` (same-origin, worked fine under
//     the media-src below at the time) to a real `<video src="...">` pointing
//     DIRECTLY at a short-lived presigned MinIO URL (ContentService.
//     getPresignedDownloadUrl / MinioStorageClient's publicClient — see that
//     file's comments) so the browser's native media engine can issue real
//     Range requests straight to MinIO for seeking. That presigned URL's
//     origin is MINIO_PUBLIC_ENDPOINT:MINIO_PUBLIC_PORT (http://localhost:9000
//     by default — the SAME address the backend signs against, see
//     minio.client.ts's publicClient), which is a DIFFERENT origin from this
//     frontend (different port) — 'self' alone in media-src does NOT cover
//     it. PDF/doc preview still uses blob: (unchanged), hence 'blob:' stays
//     on img-src/media-src/frame-src too.
//   - Bug found via real browser reproduction (2026-08-18): this CSP was
//     never updated when the video src switched to a direct cross-origin
//     MinIO URL — Chrome silently blocks the <video> element's load (CSP
//     violation, `Refused to load media because it violates ... media-src`
//     in the console), which looks EXACTLY like "video renders with
//     controls, but stays a black box with duration 0:00" — no JS-visible
//     MediaError fires for a CSP-blocked resource in every case, so even the
//     onError handler added earlier for other load failures didn't catch
//     this one. Invisible to curl/PowerShell/DB checks (CSP is enforced by
//     the browser's rendering engine only, never touches the HTTP
//     response itself) — every non-browser check of this file (published
//     flag, video_watch_progress row, direct presigned-URL fetch, direct
//     Range GET, ffprobe of the downloaded bytes) came back completely
//     clean, which is exactly why this bug needed an actual browser to
//     reproduce.
//   - Fonts: next/font/google self-hosts the woff2 files at build time
//     (served from /_next/static/media), no fonts.googleapis.com request
//     ever happens at runtime — confirmed via curl on the rendered HTML.
//
// No HSTS header: every environment this app currently runs in is plain
// HTTP on localhost (docker-compose.yml binds frontend/keycloak/moodle to
// 127.0.0.1, no TLS termination anywhere in front of them) — HSTS is a
// browser no-op over plain HTTP, so it's left out rather than added as
// dead weight; add it if/when a real TLS-terminating reverse proxy goes in
// front of this stack.
//
// Read directly from process.env (NOT NEXT_PUBLIC_*/a build ARG) — unlike
// values baked into the client bundle, this only needs to be known by the
// Next.js SERVER process that runs this headers() callback per-request, and
// mirrors the exact same MINIO_PUBLIC_ENDPOINT/PORT/USE_SSL vars (same
// names, same defaults) the backend already uses to SIGN presigned URLs
// against (see docker-compose.yml's backend service env and
// minio.client.ts's publicClient) — so this only ever needs to match
// whatever origin the backend is actually handing the browser, not be
// hand-kept in sync separately.
const { buildSecurityHeaders } = require("./lib/securityHeaders");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // Next.js adds "X-Powered-By: Next.js" to every response by default —
  // pure information disclosure (confirms framework/version fingerprint to
  // an attacker), no functional purpose. Off by default in `next` itself
  // once this is set.
  poweredByHeader: false,
  async headers() {
    return [
      {
        // Every route, including ones middleware.ts's matcher deliberately
        // skips (login/verify/api/auth) — headers() runs at the Next.js
        // server layer for ALL responses regardless of middleware matcher,
        // so this is the one place that reliably covers every page.
        source: "/:path*",
        headers: buildSecurityHeaders(process.env),
        /* Security header rationale:
          // SAMEORIGIN, not DENY — nothing here needs to be iframed by a
          // third party, but the app's own PDF preview embeds a same-origin
          // blob: iframe (see app/(app)/learning/[id]/page.tsx), and CSP
          // frame-ancestors 'self' below is the modern/authoritative version
          // of this same rule for browsers that honor both.
          X-Frame-Options: SAMEORIGIN
          Referrer-Policy: strict-origin-when-cross-origin
          // Nothing in this codebase calls getUserMedia/geolocation/payment
          // APIs (verified via grep) — safe to disable outright. Deliberately
          // NOT restricting "fullscreen": the native <video controls>
          // fullscreen button (learning page's video player) depends on it.
          Permissions-Policy disables unused browser capabilities.
        */
      },
    ];
  },
  async rewrites() {
    return {
      // fallback rewrites run after Next.js's own routes (including the
      // app/api/auth/[...nextauth] catch-all) are checked, so NextAuth
      // always handles /api/auth/* itself instead of this proxying it to
      // the NestJS backend, which has no such routes.
      fallback: [
        {
          // Proxy remaining API calls to the NestJS backend during local dev
          // e.g. fetch('/api/enrollments') -> http://backend:4000/enrollments
          source: "/api/:path*",
          destination: `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/:path*`,
        },
      ],
    };
  },
};

module.exports = nextConfig;
