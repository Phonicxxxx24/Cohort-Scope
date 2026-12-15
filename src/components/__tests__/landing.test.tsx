import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CoinGeckoBadge } from '@/components/CoinGeckoBadge';
import LandingPage from '@/app/page';

describe('Phase 3 Landing Page, CoinGeckoBadge & 60fps CSS', () => {
  it('renders CoinGeckoBadge with required attribution text and link', () => {
    const html = renderToStaticMarkup(<CoinGeckoBadge />);
    expect(html).toContain('Powered by CoinGecko API');
    expect(html).toContain('href="https://www.coingecko.com/en/api"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('renders editorial Landing Page sections, CTAs, formulas, and footer links', () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain('SUPERTEAM EARN × COINGECKO · SOLANA ANALYTICS');
    expect(html).toContain('See Who’s Winning, and Who’s Exit Liquidity, on Solana.');
    expect(html).toContain('href="/terminal"');
    expect(html).toContain('href="/terminal?autopsy=top"');
    expect(html).toContain('href="/embed/overview"');
    expect(html).toContain('href="/api/actions/autopsy"');
    expect(html).toContain('Wash-Volume Ratio');
    expect(html).toContain('Extraction Index (0–100)');
    expect(html).toContain('Smart vs. Fresh Flow');
    expect(html).toContain('Powered by CoinGecko API');
  });

  it('enforces matte GPU-composited CSS without backdrop-filter blur', () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src/app/globals.css'),
      'utf8',
    );
    expect(css).toContain('@keyframes meshDrift');
    expect(css).toContain('translate3d');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('contain: layout style paint');
    expect(css.toLowerCase()).not.toContain('backdrop-filter');
  });
});
