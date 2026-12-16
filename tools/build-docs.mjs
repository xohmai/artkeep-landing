#!/usr/bin/env node
// Render the product repository's guides with the same GFM renderer used by Artkeep.
// The generated pages are deployable as-is, without a Markdown runtime or a backend.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = process.argv[2] || process.env.ARTKEEP_REPO;
if (!project) throw new Error('用法：node tools/build-docs.mjs /path/to/artkeep');
const require = createRequire(resolve(project, 'apps/web/package.json'));
const { createElement: h, Children, isValidElement, cloneElement } = require('react');
const { renderToStaticMarkup: render } = require('react-dom/server');
const markdown = require('react-markdown').default;
const gfm = require('remark-gfm').default;
const site = fileURLToPath(new URL('../', import.meta.url));
const home = readFileSync(join(site, 'index.html'), 'utf8');
const repo = 'https://github.com/xohmai/artkeep';
const published = 'https://xohmai.github.io/artkeep-landing/';
const pages = [
  { source: 'README.md', file: 'index.html', name: '使用指南', title: 'Artkeep 使用指南', lead: '快速部署、发布第一份工件，并完成人机协同评审闭环。', icon: 'file-text' },
  { source: 'docs/reference.md', file: 'reference.html', name: 'CLI 与 MCP 速查', lead: '命令行、本地 MCP 工具与无 Node.js Python 脚本高密度速查。', icon: 'file-code-2' },
  { source: 'skills/artkeep/SKILL.md', file: 'skill.html', name: 'Agent Skill', title: 'Artkeep Agent Skill', lead: '面向 Coding Agent 的标准接入规范与四条安全协作约束。', icon: 'file-search' },
  { source: 'docs/operations.md', file: 'operations.html', name: '部署与运维', lead: '生产环境变量、Nginx 反代、权限审计与离线备份恢复清单。', icon: 'panels-top-left' },
  { source: 'README.en.md', file: 'en.html', name: 'User guide', title: 'Artkeep user guide', lead: 'Self-host in minutes, publish versioned artifacts, and collaborate with agents.', icon: 'file-text', en: true },
  { source: 'packages/cli/README.en.md', file: 'cli.html', name: 'CLI and MCP', lead: 'Compact reference for the Artkeep CLI, local stdio MCP server, and Python script.', icon: 'file-code-2', en: true },
];

// Keep the source repository's relative links working on GitHub Pages subpaths.
function resolveLink(href, source) {
  if (href.startsWith('#')) return href;
  if (href.startsWith(published)) return '../' + href.slice(published.length);
  if (href === repo + '#quick-start') return 'en.html#quick-start';
  if (href === repo + '#快速开始') return './#快速开始';
  const prefix = repo + '/blob/main/';
  const [path, hash] = href.split('#');
  if (!path.startsWith(prefix) && /^(?:[a-z]+:|\/)/i.test(path)) return href;
  const target = path.startsWith(prefix) ? path.slice(prefix.length) : posix.join(posix.dirname(source), path);
  if (target === 'packages/cli/README.md') return 'reference.html' + (hash ? '#' + hash : '');
  const page = pages.find(item => item.source === target);
  if (!page && target.endsWith('.md')) throw new Error(`未收录的文档链接 ${source} → ${href}`);
  const fallback = `${repo}/${target.endsWith('/') ? 'tree' : 'blob'}/main/${target}`;
  return (page?.file || fallback) + (hash ? '#' + hash : '');
}

const textOf = value => Array.isArray(value) ? value.map(textOf).join('')
  : typeof value === 'string' ? value : value?.props ? textOf(value.props.children) : '';
const escape = value => render(value);
const icon = name => `<svg aria-hidden="true" class="icon"><use href="#i-${name}"/></svg>`;
const sprite = new Map([...home.matchAll(/<symbol id="([^"]+)"[\s\S]*?<\/symbol>/g)].map(([svg, id]) => [id, svg]));
const initialTheme = home.match(/<script>[\s\S]*?<\/script>/)[0].replaceAll("'assets/", "'../assets/");
const copyButton = home.match(/<template id="copy-button">[\s\S]*?<\/template>/)[0];

// Build-time syntax highlighting (preserves exact textContent for clipboard copy).
function highlightLine(line, lang) {
  const spans = [];
  let key = 0;
  const push = (cls, text) => spans.push(cls ? h('span', { className: cls, key: key++ }, text) : text);

  if (lang === 'json') {
    const rx = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?/g;
    let last = 0;
    for (const m of line.matchAll(rx)) {
      if (m.index > last) push(null, line.slice(last, m.index));
      if (m[1]) {
        push(m[2] ? 'hl-key' : 'hl-str', m[1]);
        if (m[2]) push(null, m[2]);
      } else if (m[3]) push('hl-kw', m[3]);
      else push('hl-num', m[0]);
      last = m.index + m[0].length;
    }
    if (last < line.length) push(null, line.slice(last));
    return spans;
  }

  if (lang === 'yaml') {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) return [h('span', { className: 'hl-com', key: 0 }, line)];
    const m = line.match(/^(\s*-\s+)?([A-Za-z0-9_.-]+)(:)(\s*)(.*)$/);
    if (m) {
      if (m[1]) push(null, m[1]);
      push('hl-key', m[2]);
      push(null, m[3] + m[4]);
      if (m[5]) push(/^["']/.test(m[5]) ? 'hl-str' : /^\d+$/.test(m[5]) ? 'hl-num' : 'hl-val', m[5]);
      return spans;
    }
    const dash = line.match(/^(\s*-\s+)(["'].*["'])$/);
    if (dash) {
      push(null, dash[1]);
      push('hl-str', dash[2]);
      return spans;
    }
    return [line];
  }

  if (lang === 'nginx') {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) return [h('span', { className: 'hl-com', key: 0 }, line)];
    const m = line.match(/^(\s*)(location|proxy_pass|proxy_set_header|client_max_body_size)(\b.*)$/);
    if (m) {
      push(null, m[1]);
      push('hl-kw', m[2]);
      const rest = m[3];
      const rx = /(\$[a-z_]+|\b\d+[mkg]?\b|https?:\/\/[^\s;]+)/gi;
      let last = 0;
      for (const t of rest.matchAll(rx)) {
        if (t.index > last) push(null, rest.slice(last, t.index));
        push(t[0].startsWith('$') ? 'hl-flag' : t[0].startsWith('http') ? 'hl-str' : 'hl-num', t[0]);
        last = t.index + t[0].length;
      }
      if (last < rest.length) push(null, rest.slice(last));
      return spans;
    }
    return [line];
  }

  if (lang === 'bash' || lang === 'sh') {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) return [h('span', { className: 'hl-com', key: 0 }, line)];
    const rx = /(#\s[^\n]*$|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\$[A-Za-z_][A-Za-z0-9_]*|\$\{[^}]+\}|(?<=\s)--?[a-zA-Z0-9-]+|\b(?:git|cd|docker|curl|npm|npx|pnpm|artkeep|python3|mkdir|printf|export|trap|tar|umask|set)\b)/g;
    let last = 0;
    for (const m of line.matchAll(rx)) {
      if (m.index > last) push(null, line.slice(last, m.index));
      const tok = m[0];
      if (tok.startsWith('#')) push('hl-com', tok);
      else if (tok.startsWith("'") || tok.startsWith('"')) push('hl-str', tok);
      else if (tok.startsWith('$')) push('hl-key', tok);
      else if (tok.startsWith('-')) push('hl-flag', tok);
      else push('hl-kw', tok);
      last = m.index + tok.length;
    }
    if (last < line.length) push(null, line.slice(last));
    return spans;
  }

  return [line];
}

function highlightCode(source, lang) {
  const lines = source.split('\n');
  const out = [];
  lines.forEach((line, idx) => {
    out.push(...highlightLine(line, lang));
    if (idx < lines.length - 1) out.push('\n');
  });
  return out;
}

const CALLOUTS = {
  NOTE: { cls: 'note', zh: '说明', en: 'Note' },
  TIP: { cls: 'tip', zh: '提示', en: 'Tip' },
  IMPORTANT: { cls: 'important', zh: '关键规则', en: 'Important' },
  WARNING: { cls: 'warning', zh: '注意', en: 'Warning' },
  CAUTION: { cls: 'warning', zh: '警惕', en: 'Caution' },
};

function renderCallout(children, en) {
  const list = Children.toArray(children).filter(child => !(typeof child === 'string' && !child.trim()));
  const first = list[0];
  if (!isValidElement(first) || first.type !== 'p') return h('blockquote', {}, children);
  const firstChildren = Children.toArray(first.props.children);
  const lead = firstChildren[0];
  if (typeof lead !== 'string') return h('blockquote', {}, children);
  const match = lead.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*\n?/);
  if (!match) return h('blockquote', {}, children);
  const meta = CALLOUTS[match[1]];
  const restLead = lead.slice(match[0].length);
  const updatedFirstChildren = restLead ? [restLead, ...firstChildren.slice(1)] : firstChildren.slice(1);
  const body = [];
  if (updatedFirstChildren.length) body.push(cloneElement(first, { key: 'p0' }, updatedFirstChildren));
  for (let i = 1; i < list.length; i++) body.push(list[i]);
  return h('aside', { className: `callout callout-${meta.cls}` },
    h('p', { className: 'callout-title' }, en ? meta.en : meta.zh),
    ...body);
}

function quickCards(page) {
  if (page.file === 'index.html') {
    return `<div class="docs-cards" aria-label="快速入口">
        <a class="docs-card" href="#快速开始"><strong>5 分钟自部署</strong><span>Docker 一键启动、健康检查与首位管理员初始化</span></a>
        <a class="docs-card" href="reference.html"><strong>CLI 与 MCP 速查</strong><span>命令行参数、本地 MCP 9 个工具与 Python 兜底</span></a>
        <a class="docs-card" href="operations.html"><strong>生产部署与运维</strong><span>Nginx 反向代理、密钥权限与离线备份恢复</span></a>
      </div>`;
  }
  if (page.file === 'en.html') {
    return `<div class="docs-cards" aria-label="Quick links">
        <a class="docs-card" href="#quick-start"><strong>Self-host in 5 min</strong><span>Single Docker container, health check &amp; first admin</span></a>
        <a class="docs-card" href="cli.html"><strong>CLI &amp; MCP reference</strong><span>Commands, local stdio MCP server &amp; Python script</span></a>
        <a class="docs-card" href="operations.html"><strong>Operations (中文)</strong><span>Reverse proxy, API keys, backups &amp; recovery</span></a>
      </div>`;
  }
  return '';
}

function build(page) {
  const { source, file, name, title = name, lead, en } = page;
  const t = (zh, english) => en ? english : zh;
  const sections = [];
  const components = {
    a: ({ href, children }) => h('a', { href: resolveLink(href, source) }, children),
    blockquote: ({ children }) => renderCallout(children, en),
    table: ({ children }) => h('div', { className: 'table-wrap', tabIndex: 0 }, h('table', {}, children)),
    pre: ({ children }) => {
      const language = children.props.className?.replace('language-', '') || 'text';
      const label = { bash: 'Bash', sh: 'Shell', nginx: 'Nginx', yaml: 'YAML', json: 'JSON' }[language] || language.toUpperCase();
      const raw = textOf(children).replace(/\n$/, '');
      return h('div', { className: 'code' }, h('div', { className: 'code-label' }, label),
        h('pre', { tabIndex: 0 }, h('code', { className: children.props.className }, highlightCode(raw, language))));
    },
  };
  for (const tag of ['h2', 'h3']) {
    components[tag] = ({ children }) => {
      const text = textOf(children);
      const id = text.toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-');
      if (sections.some(section => section.id === id)) throw new Error(`${source} 中的标题 ID 重复 ${id}`);
      sections.push({ text, id, tag });
      return h(tag, { id, tabIndex: -1 }, children, h('a', { href: '#' + id, className: 'permalink',
        'aria-label': t(`定位到${text}`, `Link to ${text}`) }, '#'));
    };
  }
  // Replace registry metadata, the source title and the README link bar with site navigation.
  const body = readFileSync(join(project, source), 'utf8').replaceAll('\r\n', '\n')
    .replace(/^---\n[\s\S]*?\n---\n+/, '').replace(/^# [^\n]+\n+/, '').replace(/^\[[^\n]+ · [^\n]+\n+/, '');
  const article = render(h(markdown, { components, remarkPlugins: [gfm], skipHtml: true }, body));
  const group = pages.filter(item => item.en === en);
  const current = group.indexOf(page);
  const language = ['cli.html', 'reference.html'].includes(file) ? (en ? 'reference.html' : 'cli.html') : (en ? './' : 'en.html');
  const route = item => item.file === 'index.html' ? './' : item.file;
  const links = group.map(item => `<a href="${route(item)}"${item === page ? ' aria-current="page"' : ''}>${icon(item.icon)}${item.name}</a>`).join('\n        ');
  const toc = sections.map(({ text, id, tag }) => `<a href="#${escape(id)}"${tag === 'h3' ? ' class="subsection"' : ''}>${escape(text)}</a>`).join('\n        ');
  const prev = group[current - 1];
  const next = group[current + 1];
  const content = `<a class="skip" href="#content">${t('跳到正文', 'Skip to content')}</a>
<header class="docs-header site-header">
  <div class="docs-wrap nav-bar">
    <a href="../" class="brand" aria-label="${t('Artkeep 首页', 'Artkeep home')}"><svg aria-hidden="true"><use href="#logo"/></svg>Artkeep</a>
    <a class="docs-label" href="${route(group[0])}">${t('文档', 'Docs')}</a>
    <nav class="nav-tools" aria-label="${t('主导航', 'Main')}">
      <a class="home-link" href="../">${t('返回官网', 'Website')}</a>
      <a href="${language}" lang="${t('en', 'zh-CN')}">${t('English', '简体中文')}</a>
      <a class="github" href="${repo}" aria-label="GitHub" target="_blank" rel="noopener"><svg aria-hidden="true"><use href="#github"/></svg><span>GitHub</span>${icon('arrow-up-right')}</a>
      <button type="button" id="theme-toggle" aria-label="${t('切换主题', 'Switch theme')}">${icon('sun')}${icon('moon')}</button>
    </nav>
  </div>
  <button type="button" id="contents-toggle" aria-haspopup="dialog" aria-controls="contents-drawer" aria-expanded="false">${icon('menu')}${t('目录', 'Menu')}<span>${name}</span></button>
</header>
<div class="docs-wrap docs-layout">
  <aside class="docs-sidebar">
    <nav id="docs-nav" aria-label="${t('文档导航', 'Documentation')}">
      <div class="docs-pages">
        ${links}
      </div>
      <p>${t('本页目录', 'On this page')}</p>
      <div class="docs-toc">
        <a href="#overview" aria-current="location">${t('概览', 'Overview')}</a>
        ${toc}
      </div>
    </nav>
  </aside>
  <main id="content" tabindex="-1">
    <article class="docs-body">
      <header class="docs-hero">
        <h1 id="overview" tabindex="-1">${title}</h1>
        ${lead ? `<p class="docs-lead">${escape(lead)}</p>` : ''}
      </header>
      ${quickCards(page)}
${article}
    </article>
    <nav class="docs-pager" aria-label="${t('文档翻页', 'More documentation')}">
      ${prev ? `<a rel="prev" href="${route(prev)}">${icon('arrow-left')}${prev.name}</a>` : ''}
      ${next ? `<a rel="next" href="${route(next)}">${next.name}${icon('arrow-right')}</a>` : ''}
    </nav>
    <div class="docs-meta">
      <a href="${repo}/blob/main/${source}" target="_blank" rel="noopener">${t('在 GitHub 查看原文', 'View source on GitHub')}${icon('arrow-up-right')}</a>
      <a href="#overview">${t('回到顶部', 'Back to top')}${icon('arrow-up')}</a>
    </div>
  </main>
</div>
<dialog id="contents-drawer" aria-labelledby="drawer-label">
  <div class="drawer-bar"><strong id="drawer-label">${t('文档目录', 'Documentation')}</strong><button type="button" autofocus aria-label="${t('关闭目录', 'Close menu')}">${icon('x')}</button></div>
</dialog>
${en ? copyButton.replace('复制代码', 'Copy code') : copyButton}`;
  const icons = [...new Set([...content.matchAll(/<use href="#([\w-]+)"/g)].map(match => match[1]))].map(id => {
    if (!sprite.has(id)) throw new Error(`缺少图标 ${id}`);
    return sprite.get(id);
  });
  return `<!doctype html>
<!-- Generated from ${source} by tools/build-docs.mjs -->
<html lang="${t('zh-CN', 'en')}" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${name} · ${t('Artkeep 文档', 'Artkeep Docs')}</title>
  <meta name="theme-color" content="#0e0d0b">
  <link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">
  ${initialTheme}
  <link rel="stylesheet" href="../styles.css">
  <link rel="stylesheet" href="docs.css">
  <script src="../site.js" defer></script>
  <script src="docs.js" defer></script>
  <noscript><style>#theme-toggle, #contents-toggle { display:none } @media (max-width:880px) { .docs-layout .docs-sidebar { display:block; position:static; height:auto; border:0 } }</style></noscript>
</head>
<body>
<svg width="0" height="0" class="symbols" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
${icons.join('\n')}
</svg>
${content}
</body>
</html>
`;
}

mkdirSync(join(site, 'docs'), { recursive: true });
for (const page of pages) {
  const html = build(page);
  writeFileSync(join(site, 'docs', page.file), html);
  console.log(`${page.source} → docs/${page.file}`);
}
