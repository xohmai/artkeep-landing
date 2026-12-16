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
  '.jpg': 'image/jpeg',
  '.zip': 'application/zip',
};

const server = createServer(async (req, res) => {
  let status = 404;
  let body = 'not found';
  try {
    const url = new URL(req.url, 'http://x');
    let rel = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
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

const watch = (page, name) => {
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`[${name}] console.${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[${name}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`[${name}] requestfailed: ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`[${name}] HTTP ${r.status()}: ${r.url()}`));
};

async function inspect(device, width, height, theme) {
  const name = `${device}-${theme}`;
  const page = await browser.newPage();
  watch(page, name);
  const check = (ok, message) => { if (!ok) problems.push(`[${name}] ${message}`); };
  const shot = async (label, fullPage = false) => {
    // 等待快速跳转后吸顶导航和独立图层都完成合成。
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await page.screenshot({ path: join(outDir, `${name}-${label}.png`), fullPage });
  };
  await page.setViewport({ width, height, isMobile: width <= 740, hasTouch: width <= 740 });
  // 即使系统偏好浅色，首次访问也应遵循产品默认值。
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await page.goto(base, { waitUntil: 'networkidle0' });
  const activeTheme = () => page.evaluate(() => document.documentElement.dataset.theme);
  check(await activeTheme() === 'dark', '首次访问应为深色');
  if (theme === 'light') {
    if (width <= 740) await page.tap('#theme-toggle');
    else await page.click('#theme-toggle');
    check(await activeTheme() === 'light', '未切换到浅色');
    await page.mouse.move(0, 0);
    await page.reload({ waitUntil: 'networkidle0' });
    check(await activeTheme() === 'light', '刷新后未保留主题');
  }
  await page.evaluate(() => document.fonts.ready);
  const colors = await page.evaluate(() => {
    const read = (selector, prop) => {
      const rgb = getComputedStyle(document.querySelector(selector))[prop];
      return '#' + rgb.match(/\d+/g).map((channel) => Number(channel).toString(16).padStart(2, '0')).join('');
    };
    return [read('body', 'backgroundColor'), read('.tour', 'backgroundColor'), read('.viewer-image', 'backgroundColor'),
      read('body', 'color'), read('.primary', 'backgroundColor'), read('h1 em', 'color'), read('.brand svg', 'color'),
      document.querySelector('meta[name="theme-color"]').content];
  });
  const expected = theme === 'dark'
    ? ['#0e0d0b', '#151310', '#1d1a15', '#f3eee4', '#e0a14e', '#e0a14e', '#f3eee4', '#0e0d0b']
    : ['#f3efe6', '#ebe6da', '#e5dfd2', '#1b1813', '#995b17', '#7d4f10', '#14120f', '#f3efe6'];
  check(colors.every((c, i) => c === expected[i]), `页面配色偏离主题规范 ${colors.join(' ')}`);
  const report = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((el) => el.id);
    const hashes = [...document.querySelectorAll('[href^="#"]')].map((el) => el.getAttribute('href').slice(1));
    return {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      broken: hashes.filter((id) => !ids.includes(id)),
      duplicate: ids.filter((id, index) => ids.indexOf(id) !== index),
      loaded: [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family),
    };
  });
  console.log(name, report);
  check(report.width === width, '页面横向溢出');
  check(!report.broken.length && !report.duplicate.length, '检查图标和锚点 ID');
  await page.waitForSelector('.stack.moving', { timeout: 3000 });
  const stack = await page.evaluate(() => {
    const el = document.querySelector('.stack');
    const images = [...el.querySelectorAll('img')];
    const animations = el.getAnimations({ subtree: true });
    return {
      ready: images.length === 3 && images.every((img) => img.naturalWidth > 0),
      floats: animations.filter((a) => a.animationName === 'hover-plate' && a.playState === 'running').length,
      height: el.offsetHeight,
    };
  });
  check(stack.ready && stack.floats === 3, '首屏三层动效未正常加载');
  const aligned = () => page.evaluate(() => {
    const logo = document.querySelector('.slate img').getBoundingClientRect();
    const bars = document.querySelector('.chart rect').parentElement.getBoundingClientRect();
    return Math.abs(logo.left + logo.width * .502 - (bars.left + bars.width / 2)) < .5;
  });
  check(await aligned(), '纸面图表与顶层标志未对齐');
  await shot('hero');
  if (width > 740) {
    const art = await page.$eval('.stack', (el) => el.getBoundingClientRect().toJSON());
    await page.mouse.move(art.left + art.width * .8, art.top + art.height / 2);
    await page.evaluate(() => Promise.all(document.querySelector('.stack').getAnimations({ subtree: true })
      .filter((animation) => animation.transitionProperty === 'translate').map((animation) => animation.finished)));
    check(await aligned(), '鼠标移动后纸面图表偏离中轴');
    await page.mouse.move(0, 0);
  }
  await page.evaluate(() => document.querySelector('#story').scrollIntoView({ behavior: 'instant' }));
  await page.waitForSelector('.stack[data-paused]', { timeout: 2000 });
  check(await page.$eval('.stack', (el) => el.getAnimations({ subtree: true }).every((a) => a.playState === 'paused')), '离屏后动画未暂停');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForSelector('.stack:not([data-paused])', { timeout: 2000 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  check(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior === 'auto'), '减少动态效果时应停用平滑滚动');
  check(await page.$eval('.stack', (el, h) => !el.getAnimations({ subtree: true }).length && el.offsetHeight === h, stack.height), '静态模式应停用首屏动效并保持原尺寸');
  check(await aligned(), '静态模式下纸面图表偏离中轴');
  for (const id of ['product', 'story', 'formats', 'start', 'faq', 'top']) {
    await page.evaluate((anchor) => document.getElementById(anchor).scrollIntoView(), id);
    await page.evaluate(() => Promise.all([document.querySelector('.screen img').decode(), document.querySelector('.format-shot img').decode()]));
    if (id !== 'top') await shot(id);
  }
  await shot('full', true);

  if (width <= 740) {
    await page.tap('#nav-toggle');
    await shot('menu');
    await page.tap('#nav-menu a[href="#start"]');
    check(await page.evaluate(() => location.hash === '#start' && !document.querySelector('#nav-menu').offsetHeight), '移动菜单跳转失败');
    await page.evaluate(() => window.scrollTo(0, 0));
  }

  await page.click('#demo');
  check(await page.evaluate(() => location.hash === '#story' && !document.querySelector('dialog').open), '评审入口没有定位到四步演示');
  await page.click('.screen');
  await page.waitForSelector('dialog[open]', { timeout: 2000 });
  await page.keyboard.press('ArrowRight');
  await page.evaluate(() => document.querySelector('dialog img').decode());
  check(await page.evaluate(() => document.querySelector('dialog img').src.endsWith('api-review.webp')), '演示翻页失败');
  await shot('demo');
  await page.click('.zoom');
  check(await page.evaluate(() => document.querySelector('.viewer-image').scrollWidth > document.querySelector('.viewer-image').clientWidth), '截图未放大');
  await page.keyboard.press('Escape');
  check(await page.evaluate(() => !document.querySelector('dialog').open && document.activeElement.matches('.screen')), '预览关闭后焦点未还原');
  for (let i = 0; i < 4; i++) {
    await page.click(`.steps a:nth-child(${i + 1})`);
    const selected = await page.evaluate(async (index) => {
      const step = document.querySelectorAll('.steps a')[index];
      const image = document.querySelector('.screen img');
      await image.decode();
      const expected = innerWidth <= 740 ? new URL(step.dataset.focus, location.href).href : step.href;
      return image.currentSrc === expected && step.matches('[aria-current=step]') && !document.querySelector('dialog').open;
    }, i);
    check(selected, `评审第 ${i + 1} 步未切换到对应截图`);
    if (i === 1) await shot('comment');
  }
  await page.click('.practice a[href="#practice"]');
  check(await page.$eval('#practice', el => el.open), '动手练习没有展开');
  await page.click('#practice .sample');
  check(await page.$eval('dialog img', el => el.src.endsWith('api-compare.webp')), '练习未打开版本对比');
  await page.click('.close');
  await page.click('.hero-agent a');
  check(await page.$eval('#mcp', el => el.open), 'Agent 入口没有展开');
  check(await page.$eval('#setup', el => el.open), '网页首次上传默认应展开');
  await page.click('#setup .sample');
  check(await page.$eval('dialog', el => el.open && el.querySelector('.viewer-controls').hidden), '单张示例预览失败');
  await page.click('.close');

  await page.evaluate(() => document.querySelector('#formats').scrollIntoView());
  for (const type of ['markdown', 'excel', 'csv']) {
    const link = `.format-list [data-format="${type}"]`;
    await page.click(link);
    await page.click('.format-modes button:last-child');
    const switched = await page.evaluate(async selector => {
      const img = document.querySelector('.format-shot img');
      await img.decode();
      return img.currentSrc.endsWith(document.querySelector(selector).dataset.alt)
        && document.querySelector('.format-shot').href === img.currentSrc && !document.querySelector('dialog').open;
    }, link);
    check(switched, `${type} 第二种视图未切换`);
    await page.click('.format-shot');
    check(await page.evaluate(() => document.querySelector('dialog img').src === document.querySelector('.format-shot').href), '预览内容和大图不一致');
    await page.keyboard.press('Escape');
    await page.click('.format-modes button:first-child');
  }
  await page.focus('.format-list a');
  await page.keyboard.press('ArrowRight');
  check(await page.$eval('.format-list [aria-current]', el => el.dataset.format === 'html'), '格式方向键切换失败');
  await page.keyboard.press('Home');
  check(await page.$eval('.format-shot img', async (img, w) => {
    await img.decode();
    return img.currentSrc.endsWith(w <= 600 ? 'markdown-mobile.webp' : 'markdown.webp');
  }, width), 'Markdown 没有使用对应的截图');
  await page.click('.format-caption a');
  for (let index = 0; index < 8; index++) {
    const matches = await page.evaluate(async (i) => {
      const img = document.querySelector('dialog img');
      await img.decode();
      return img.src === document.querySelectorAll('.format-list a')[i].href && img.src === document.querySelector('.format-shot').href;
    }, index);
    check(matches, `格式预览 ${index + 1} 错误`);
    if (index === 4) await shot('spreadsheet');
    await page.click('.next');
  }
  await page.click('.close');

  await page.evaluate(() => document.querySelectorAll('details').forEach((el) => { el.open = true; }));
  check(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), '展开技术文档后页面横向溢出');
  // 检查复制的内容，同时避免改写运行测试的电脑上的剪贴板。
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => { window.copiedCommand = text; };
  });
  await page.click('#deploy .copy');
  await page.waitForSelector('#deploy .copy.success', { timeout: 2000 });
  check(await page.evaluate(() => window.copiedCommand === 'git clone https://github.com/xohmai/artkeep.git\ncd artkeep\ndocker compose up -d'), '部署命令复制不完整');
  await page.click('#cli .code:last-of-type .copy');
  check(await page.evaluate(() => window.copiedCommand === 'artkeep publish projects-api/ --title "项目列表 API" --main api.md --private'), 'v1 发布命令错误');
  await page.click('#mcp .code:last-of-type .copy');
  check(await page.evaluate(() => {
    const server = JSON.parse(window.copiedCommand).mcpServers.artkeep;
    return server.command === 'artkeep' && server.args.join(' ') === 'mcp';
  }), 'MCP 示例配置错误');
  const invalid = await page.evaluate(async () => {
    const targets = [...document.querySelectorAll('a[href$=".webp"]')];
    const states = await Promise.all(targets.map(async ({ href }) => {
      const image = new Image();
      image.src = href;
      try { await image.decode(); } catch { return href; }
    }));
    return states.filter(Boolean);
  });
  check(!invalid.length, `截图无法加载 ${invalid.join(', ')}`);
  check(await page.evaluate(async () => {
    const links = [...document.querySelectorAll('a[download]')];
    if (!links.length || links.some(a => a.href !== links[0].href)) return false;
    const response = await fetch(links[0].href);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return response.ok && bytes[0] === 80 && bytes[1] === 75;
  }), 'v1 示例包下载异常');

  await page.goto(base + 'docs/', { waitUntil: 'load' });
  check(await activeTheme() === theme, '文档没有沿用首页主题');
  const mobileMenu = width <= 880;
  const openMenu = async () => { if (mobileMenu) await page.click('#contents-toggle'); };
  await page.evaluate(() => document.fonts.ready);
  await shot('docs');
  await openMenu();
  await Promise.all([page.waitForNavigation(), page.click('.docs-pages [href="reference.html"]')]);
  await page.evaluate(() => document.fonts.ready);
  await openMenu();
  await page.click('.docs-toc a[href="#mcp"]');
  await page.waitForSelector('.docs-toc a[href="#mcp"][aria-current=location]', { timeout: 2000 });
  check(await page.evaluate(() => {
    const top = document.querySelector('#mcp').getBoundingClientRect().top;
    const bottom = document.querySelector('.docs-header').getBoundingClientRect().bottom;
    return location.hash === '#mcp' && !document.querySelector('dialog').open && top >= bottom && top < bottom + 44;
  }), '目录定位被固定页头遮挡');
  await shot('docs-mcp');
  if (mobileMenu) {
    await openMenu();
    await shot('docs-menu');
    await page.keyboard.press('Escape');
    check(await page.evaluate(() => document.activeElement.id === 'contents-toggle'), '关闭目录后未恢复焦点');
  } else {
    check(await page.evaluate(() => document.querySelector('.docs-sidebar').getBoundingClientRect().top === document.querySelector('.docs-header').offsetHeight), '导航未固定');
  }
  await page.evaluate(() => document.getElementById('九个工具').scrollIntoView());
  await page.waitForSelector('.docs-toc a[href="#九个工具"][aria-current=location]', { timeout: 2000 });
  check(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), '文档表格溢出');
  await page.evaluate(() => { navigator.clipboard.writeText = async text => { window.copiedCommand = text; }; });
  await page.click('#mcp + p + .code .copy');
  check(await page.evaluate(() => JSON.parse(window.copiedCommand).mcpServers.artkeep.command === 'artkeep'), '文档代码复制错误');
  if (theme === 'light') {
    await page.click('#theme-toggle');
    check(await activeTheme() === 'dark', '未切换回深色');
    await page.evaluate(() => localStorage.removeItem('artkeep-theme'));
  }
  await page.close();
}

try {
  for (const theme of ['dark', 'light']) {
    await inspect('desktop', 1440, 900, theme);
    await inspect('tablet', 820, 1180, theme);
    await inspect('mobile', 390, 844, theme);
    await inspect('small', 320, 740, theme);
  }
} finally {
  await browser.close();
  server.close();
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else console.log('Layout, interactions, and assets passed.');
