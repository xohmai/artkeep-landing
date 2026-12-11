#!/usr/bin/env node
// 从 lucide-static（ISC）生成内联 SVG 精灵，写入 index.html 的 icons 区块。
// 用法：node tools/build-icons.mjs [lucide-icons 目录]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iconDir = resolve(process.argv[2] || process.env.LUCIDE_DIR || '/tmp/artkeep-dev/node_modules/lucide-static/icons');
const htmlPath = join(root, 'index.html');
const html = readFileSync(htmlPath, 'utf8');

const used = [...new Set([...html.matchAll(/href="#(i-[a-z0-9-]+)"/g)].map((m) => m[1]))].sort();
const symbols = [];
const missing = [];
for (const id of used) {
  const name = id.slice(2);
  const file = join(iconDir, `${name}.svg`);
  if (!existsSync(file)) { missing.push(name); continue; }
  const svg = readFileSync(file, 'utf8');
  const inner = svg
    .replace(/[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/\s*\n\s*/g, '')
    .trim();
  symbols.push(`<symbol id="${id}" viewBox="0 0 24 24">${inner}</symbol>`);
}
if (missing.length) {
  console.error('缺少图标：', missing.join(', '));
  process.exit(1);
}

const start = '<!-- icons:start -->';
const end = '<!-- icons:end -->';
const a = html.indexOf(start);
const b = html.indexOf(end);
if (a < 0 || b < 0) {
  console.error('index.html 中找不到 icons 区块');
  process.exit(1);
}
const out = html.slice(0, a + start.length) + '\n' + symbols.join('\n') + '\n' + html.slice(b);
writeFileSync(htmlPath, out);
console.log(`已内联 ${symbols.length} 个图标：${used.map((s) => s.slice(2)).join(' ')}`);
