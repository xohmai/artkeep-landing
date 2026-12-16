#!/usr/bin/env node
// 按落地页实际出现的字符裁剪自托管的 woff2 字体。
// 用法：node tools/build-fonts.mjs [字体源目录]
// 依赖 subset-font、fontkit：装在本项目，或用 MODULES_DIR 指向已有 node_modules。
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importFrom } from './lib/import-from.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = resolve(process.argv[2] || process.env.FONT_DIR || '/tmp/artkeep-dev');

const { default: subsetFont } = await importFrom('subset-font');
const fontkitModule = await importFrom('fontkit');
const fontkit = fontkitModule.default ?? fontkitModule;

const html = readFileSync(join(root, 'index.html'), 'utf8');

// 只保留可见文本：去掉注释、标签和脚本
const visible = html
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
  .replace(/<[^>]+>/g, ' ');
const feedback = ['main.js', 'site.js'].map(file => readFileSync(join(root, file), 'utf8')).join('').match(/[\p{Script=Han}]+/gu);
const captions = [...html.matchAll(/data-(?:caption|title|modes|badge|callout|tag)="([^"]+)"/gu)].map(m => m[1]);
const docs = readdirSync(join(root, 'docs')).filter(file => file.endsWith('.html'))
  .map(file => readFileSync(join(root, 'docs', file), 'utf8')).join('');
const headings = [...docs.matchAll(/<h([12])[^>]*>(.*?)<\/h\1>/gu)].map(m => m[2]);
const chars = new Set(visible + captions.join('') + (feedback ?? []).join('') + headings.join(''));
for (const c of ' abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') chars.add(c);
for (const c of '→·…—–-−×%/:.()[]{}<>"\'`=+,;!?&@#$*_^~\\|') chars.add(c);
// Keep the additional body characters out of the landing page's initial font load.
const extra = new Set((docs.match(/\p{Script=Han}/gu) ?? []).filter(c => !chars.has(c)));

const jobs = [
  { in: 'NotoSerifSC-VF.ttf', out: 'noto-serif-sc.woff2' },
  { in: 'NotoSansSC-VF.ttf', out: 'noto-sans-sc.woff2' },
  { in: 'JetBrainsMono-VF.ttf', out: 'jetbrains-mono.woff2' },
  { in: 'NotoSansSC-VF.ttf', out: 'noto-sans-sc-docs.woff2', chars: extra },
];
mkdirSync(join(root, 'assets/fonts'), { recursive: true });
for (const job of jobs) {
  const glyphs = job.chars ?? chars;
  const text = [...glyphs].sort().join('');
  const source = readFileSync(join(srcDir, job.in));
  // 保留字体自己的字重轴范围，超出范围的值在 CSS 里会被钳制
  const axis = fontkit.create(source).variationAxes?.wght;
  const variationAxes = axis ? { wght: { min: axis.min, max: axis.max } } : undefined;
  const buf = await subsetFont(source, text, { targetFormat: 'woff2', variationAxes });
  if (job.out.startsWith('noto-')) {
    const result = fontkit.create(buf);
    const missing = [...glyphs].filter(c => /\p{Script=Han}/u.test(c) && !result.hasGlyphForCodePoint(c.codePointAt(0)));
    if (missing.length) throw new Error(`${job.out} 缺少汉字 ${missing.join('')}`);
  }
  writeFileSync(join(root, 'assets/fonts', job.out), buf);
  console.log(job.out.padEnd(24), (buf.length / 1024).toFixed(1) + ' KB', `${glyphs.size} 个字符`, axis ? `wght ${axis.min}-${axis.max}` : '');
}
