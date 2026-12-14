#!/usr/bin/env node
// 用无头 Chrome 打开本地页面，截图并做几项自检。
// 用法：node tools/shoot.mjs [输出目录] [chrome 路径]
// 依赖 puppeteer-core：装在本项目，或用 MODULES_DIR 指向已有 node_modules。
import { createServer } from 'node:http';
import { readFile, mkdir, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importFrom } from './lib/import-from.mjs';

const { default: puppeteer } = await importFrom('puppeteer-core');

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(process.argv[2] || '/tmp/artkeep-shots');
const chrome = process.argv[3] || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

const server = createServer(async (req, res) => {
  let status = 404;
  let body = 'not found';
  try {
    const url = new URL(req.url, 'http://x');
    let rel = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '');
    if (rel === '') rel = 'index.html';
    const file = resolve(root, rel);
    if (file === root || !file.startsWith(root + sep)) throw new Error('forbidden');
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    status = 200;
    body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  } catch {
    res.writeHead(404);
  }
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
await mkdir(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--hide-scrollbars', '--force-color-profile=srgb'],
});
const problems = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const watch = (page, name) => {
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`[${name}] console.${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[${name}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`[${name}] requestfailed: ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`[${name}] HTTP ${r.status()}: ${r.url()}`));
};

const shots = [
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
  { name: 'tablet', viewport: { width: 820, height: 1180 } },
  { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true },
];

for (const shot of shots) {
  const page = await browser.newPage();
  await page.setViewport(shot.viewport);
  if (shot.isMobile) {
    await page.setUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    );
  }
  watch(page, shot.name);
  await page.goto(base, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await wait(1500);
  await page.screenshot({ path: join(outDir, `${shot.name}-hero.png`) });

  // 逐屏截图：滚到每个区块顶部（留出导航高度）
  for (const id of ['library', 'why', 'product', 'formats', 'story', 'start', 'cli', 'mcp', 'deploy', 'security', 'closing']) {
    await page.evaluate((elId) => {
      const top = document.getElementById(elId).getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top, behavior: 'instant' });
    }, id);
    await wait(900);
    await page.screenshot({ path: join(outDir, `${shot.name}-${id}.png`) });
  }

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await wait(400);
  await page.screenshot({ path: join(outDir, `${shot.name}-full.png`), fullPage: true });

  const report = await page.evaluate(() => {
    const rectOf = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const inside = (child, parent) => {
      const c = rectOf(child);
      const p = rectOf(parent);
      return !!(c && p && c.x >= p.x - 1 && c.x + c.w <= p.x + p.w + 1 && c.y >= p.y - 1 && c.y + c.h <= p.y + p.h + 1);
    };
    const overflow = [...document.querySelectorAll('body *')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
      })
      .slice(0, 6)
      .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`);
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      docHeight: document.documentElement.scrollHeight,
      fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight}`),
      artInsideClosing: inside('.closing__art', '.closing__inner'),
      // 首屏的评论小卡片贴在截图的下沿上，可以压住一点点，不能盖住截图的内容
      chipAtShotBottom: (() => {
        const chip = rectOf('.hero__layer--chip');
        const shot = rectOf('.hero__shot');
        return !!(chip && shot && chip.y >= shot.y + shot.h - 40);
      })(),
      stageVisible: (() => {
        const stage = document.querySelector('.story__stage');
        return stage ? getComputedStyle(stage).display !== 'none' : null;
      })(),
      inlinePanels: document.querySelectorAll('.spanel--inline').length,
      overflow,
    };
  });
  console.log(shot.name, JSON.stringify(report));
  await page.close();
}

// 桌面端补充状态：导航悬停菜单、画廊中段、叙事第 2/3 步、遮罩展开中、减少动态效果
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
watch(page, 'states');
await page.goto(base, { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
await wait(1500);

await page.hover('.nav__item--has-menu:nth-child(2) .nav__trigger');
await wait(500);
await page.screenshot({ path: join(outDir, 'state-nav-hover.png'), clip: { x: 0, y: 0, width: 1440, height: 420 } });
await page.mouse.move(700, 600);

const scrollTo = async (y) => {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
  await wait(700);
};
const pos = await page.evaluate(() => {
  const top = (id) => document.getElementById(id).getBoundingClientRect().top + window.scrollY;
  const track = document.querySelector('.gallery__track');
  return { formats: top('formats'), range: track.scrollWidth - document.querySelector('.gallery__viewport').clientWidth };
});
await scrollTo(pos.formats + pos.range * 0.5);
await page.screenshot({ path: join(outDir, 'state-gallery-mid.png') });
await scrollTo(pos.formats + pos.range * 0.98);
await page.screenshot({ path: join(outDir, 'state-gallery-end.png') });

const stepTops = await page.evaluate(() =>
  [...document.querySelectorAll('.story__step')].map((el) => el.getBoundingClientRect().top + window.scrollY + el.offsetHeight / 2 - window.innerHeight / 2),
);
await scrollTo(stepTops[0]);
await page.screenshot({ path: join(outDir, 'state-story-1.png') });
await scrollTo(stepTops[1]);
await page.screenshot({ path: join(outDir, 'state-story-2.png') });
await scrollTo(stepTops[2]);
await page.screenshot({ path: join(outDir, 'state-story-3.png') });

const secTop = await page.evaluate(() => document.querySelector('.sec__panel').getBoundingClientRect().top + window.scrollY);
await scrollTo(secTop - 900 * 0.52);
await page.screenshot({ path: join(outDir, 'state-mask-mid.png') });
await scrollTo(secTop - 40);
await page.screenshot({ path: join(outDir, 'state-mask-open.png') });
await page.close();

// 减少动态效果：开场、视差、跑马灯都不应残留动画
const calm = await browser.newPage();
await calm.setViewport({ width: 1440, height: 900 });
await calm.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
watch(calm, 'reduced-motion');
await calm.goto(base, { waitUntil: 'networkidle0' });
await calm.evaluate(() => document.fonts.ready);
await wait(600);
const calmReport = await calm.evaluate(() => ({
  nativeGallery: document.documentElement.classList.contains('js--native-gallery'),
  galleryHeight: document.querySelector('#formats').style.height || 'auto',
  hiddenReveal: [...document.querySelectorAll('[data-reveal]')].filter((el) => getComputedStyle(el).opacity !== '1').length,
  heroEnterHidden: [...document.querySelectorAll('.hero [data-enter]')].filter((el) => getComputedStyle(el).opacity !== '1').length,
  marqueeAnimation: getComputedStyle(document.querySelector('.marquee__track')).animationName,
}));
console.log('reduced-motion', JSON.stringify(calmReport));
await calm.screenshot({ path: join(outDir, 'reduced-motion.png'), fullPage: true });
await calm.close();

await browser.close();
server.close();
console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'no console/network problems');
