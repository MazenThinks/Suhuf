import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const extensions = ['tsx', 'ts', 'jsx', 'js'];

const nextConfig: NextConfig = {
  // Static site, no server (architecture §2).
  output: 'export',
  // Every page is emitted as `…/index.html`, which every static host serves the same way.
  trailingSlash: true,
  // next/image optimization needs a server; images are served as-is.
  images: { unoptimized: true },
  reactStrictMode: true,
  // Don't let `next dev` write AGENTS.md: agent instructions live in CLAUDE.md, and
  // upgrades go through the owner (the stack is frozen until they agree otherwise).
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // One 404 page for unmatched URLs, outside both root layouts (src/app/global-not-found.tsx).
    globalNotFound: true,
  },
};

export default function config(phase: string): NextConfig {
  return withNextIntl({
    ...nextConfig,
    // Development-only pages are named `page.dev.tsx` (the /design review page):
    // they are routes under `next dev` and ignored by `next build`.
    pageExtensions: phase === PHASE_DEVELOPMENT_SERVER ? ['dev.tsx', ...extensions] : extensions,
  });
}
