import { chromium } from 'playwright-core'; import fs from 'node:fs';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium_headless_shell' }); const p = await b.newPage();
for (const [src, out, n] of [['icon', 'icon-192', 192], ['icon', 'icon-512', 512], ['maskable', 'maskable-192', 192], ['maskable', 'maskable-512', 512], ['maskable', 'apple-touch-icon', 180], ['icon', 'favicon-48', 48]]) { await p.setViewportSize({ width: n, height: n }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${fs.readFileSync(`public/icons/${src}.svg`, 'utf8')}`); await p.screenshot({ path: `public/icons/${out}.png`, omitBackground: true }); }
await b.close();
