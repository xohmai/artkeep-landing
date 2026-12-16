'use strict';

// Start all three layers together and suspend them while the artwork is hidden.
const artwork = document.querySelector('.hero-art');
const stack = artwork.querySelector('.stack');
const viewer = document.querySelector('.viewer');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
let inView = true;
function updateMotion() {
  stack.toggleAttribute('data-paused', !inView || document.hidden || viewer.open);
}
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    updateMotion();
  }).observe(artwork);
}
document.addEventListener('visibilitychange', updateMotion);
viewer.addEventListener('close', updateMotion);
updateMotion();
Promise.all([...stack.querySelectorAll('img')].map((img) => img.decode()))
  .then(() => stack.classList.add('moving'))
  .catch(() => {
    const fallback = new Image(1000, 960);
    fallback.alt = '';
    fallback.src = 'assets/stack.webp';
    stack.replaceChildren(fallback);
  });

function resetDepth() {
  stack.style.removeProperty('--dx');
  stack.style.removeProperty('--dy');
}
artwork.addEventListener('pointermove', (event) => {
  if (!motion.matches || event.pointerType !== 'mouse') return;
  const bounds = artwork.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width - .5;
  const y = (event.clientY - bounds.top) / bounds.height - .5;
  stack.style.setProperty('--dx', `${x * 3}%`);
  stack.style.setProperty('--dy', `${y * 6 - 4}%`);
});
artwork.addEventListener('pointerleave', resetDepth);
motion.addEventListener('change', resetDepth);

// Mobile navigation
const toggle = document.querySelector('#nav-toggle');
const nav = document.querySelector('#nav');
function updateHeader() {
  nav.classList.toggle('scrolled', window.scrollY > 6);
}
updateHeader();
window.addEventListener('scroll', updateHeader, { passive: true });
function setMenu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
}
toggle.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('click', (event) => {
  if (!nav.contains(event.target) || event.target.closest('a')) setMenu(false);
});
nav.addEventListener('focusout', (event) => {
  if (!nav.contains(event.relatedTarget)) setMenu(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    toggle.focus();
  }
});
matchMedia('(max-width: 740px)').addEventListener('change', () => setMenu(false));

// Open an anchored guide or FAQ before the browser scrolls to its contents.
function reveal(hash) {
  const target = document.getElementById(hash.slice(1));
  const section = target?.closest('details');
  if (section) section.open = true;
  if (hash === '#start') {
    document.querySelector('#deploy').open = true;
    document.querySelector('#setup').open = true;
  }
}
reveal(location.hash);
window.addEventListener('hashchange', () => reveal(location.hash));
document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener('click', () => reveal(link.hash));
});

// The walkthrough and the enlarged view use the same set of links and captions.
const steps = document.querySelector('.steps');
const screenLink = document.querySelector('.screen');
const screenImage = screenLink.querySelector('img');
const stageStatus = document.querySelector('#stage-status');
const stageCallout = document.querySelector('#stage-callout');
const frame = viewer.querySelector('.viewer-image');
const image = frame.querySelector('img');
const zoom = viewer.querySelector('.zoom');
let group;
let current;

function selectStep(step) {
  steps.querySelector('[aria-current]')?.removeAttribute('aria-current');
  step.setAttribute('aria-current', 'step');
  screenLink.href = step.href;
  screenLink.querySelector('source').srcset = step.dataset.focus;
  // 桌面端始终展示完整一致的应用窗口，拒绝突兀的模糊局部裁图；移动端通过 <source> 展示清晰焦点图。
  screenImage.src = step.href;
  screenImage.alt = step.querySelector('strong').textContent;
  screenLink.setAttribute('aria-label', `查看完整截图，${screenImage.alt}`);
  if (stageStatus && step.dataset.badge) stageStatus.textContent = step.dataset.badge;
  if (stageCallout && step.dataset.callout) stageCallout.textContent = step.dataset.callout;
}

// The label, available modes and full-size image all come from the same file link.
const formatList = document.querySelector('.format-list');
const formats = [...formatList.querySelectorAll('a')];
const preview = document.querySelector('.format-preview');
const modeGroup = preview.querySelector('.format-modes');
const formatTag = preview.querySelector('#format-tag');
const formatImage = preview.querySelector('img');
const mobileSource = preview.querySelector('source');
const mobileMarkdown = mobileSource.srcset;
const formatShot = preview.querySelector('.format-shot');
let selected = formats[0];

function selectFormat(link, mode = 0) {
  selected.removeAttribute('aria-current');
  selected = link;
  link.setAttribute('aria-current', 'true');
  const { title, format, surface = 'dark', tag = '', modes, alt } = link.dataset;
  const options = modes?.split(',');
  const label = options ? `${title} · ${options[mode]}` : title;
  // CSV 原文为深色代码视图，自动切为 dark 无边框舞台
  const resolvedSurface = format === 'csv' && mode === 1 ? 'dark' : surface;
  preview.dataset.format = format;
  preview.dataset.surface = resolvedSurface;
  preview.toggleAttribute('data-alternate', mode === 1);
  preview.querySelector('strong').textContent = title;
  if (formatTag) formatTag.textContent = tag;
  preview.querySelector('p').textContent = link.querySelector('span').textContent;
  modeGroup.hidden = !options;
  if (options) options.forEach((name, index) => {
    const button = modeGroup.children[index];
    button.textContent = name;
    button.setAttribute('aria-pressed', String(mode === index));
  });
  const src = mode ? alt : link.href;
  mobileSource.srcset = format === 'markdown' && !mode ? mobileMarkdown : src;
  formatImage.src = src;
  formatImage.alt = `${label}的界面截图`;
  formatShot.href = src;
  formatShot.setAttribute('aria-label', `查看完整截图，${label}`);
  preview.querySelector('.text-link').href = src;
  formatShot.scrollTo(0, 0);
}

[...modeGroup.children].forEach((button, index) => {
  button.addEventListener('click', () => selectFormat(selected, index));
});
formatList.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const i = formats.indexOf(event.target);
  const cols = getComputedStyle(formatList).gridTemplateColumns.split(' ').length;
  const destination = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - cols, ArrowDown: i + cols,
    Home: 0, End: formats.length - 1 }[event.key];
  if (i < 0 || destination == null) return;
  event.preventDefault();
  const link = formats[(destination + formats.length) % formats.length];
  selectFormat(link);
  link.focus();
});

function setZoom(enlarged) {
  frame.classList.toggle('large', enlarged);
  zoom.setAttribute('aria-pressed', String(enlarged));
  zoom.setAttribute('aria-label', enlarged ? '缩小截图' : '放大截图');
  frame.scrollTo(0, 0);
}

function showSample(link) {
  if (formatList.contains(link) && link !== selected) selectFormat(link);
  group = [...link.parentElement.querySelectorAll('.sample')];
  current = group.indexOf(link);
  const title = link.dataset.title || link.querySelector('strong').textContent;
  const caption = link.dataset.caption || link.querySelector('span').textContent;
  viewer.querySelector('h2').textContent = title;
  viewer.querySelector('p').textContent = caption;
  const controls = viewer.querySelector('.viewer-controls');
  controls.hidden = group.length <= 1;
  controls.querySelector('span').textContent = `${current + 1} / ${group.length}`;
  image.src = link === selected ? formatShot.href : link.href;
  image.alt = link === selected ? formatImage.alt : `${title}的界面截图`;
  setZoom(false);
  if (steps.contains(link)) selectStep(link);
  if (!viewer.open) {
    viewer.showModal();
    updateMotion();
  }
}

function move(offset) {
  if (group.length <= 1) return;
  showSample(group[(current + offset + group.length) % group.length]);
}

document.querySelectorAll('.sample, .screen, .format-preview a').forEach((link) => {
  link.addEventListener('click', (event) => {
    if (!viewer.showModal || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link === screenLink) showSample(steps.querySelector('[aria-current]'));
    else if (steps.contains(link)) selectStep(link);
    else if (formatList.contains(link)) selectFormat(link);
    else if (preview.contains(link)) showSample(selected);
    else showSample(link);
  });
});
viewer.querySelector('.prev').addEventListener('click', () => move(-1));
viewer.querySelector('.next').addEventListener('click', () => move(1));
viewer.querySelector('.close').addEventListener('click', () => viewer.close());
viewer.addEventListener('click', (event) => {
  if (event.target === viewer) viewer.close();
});
viewer.addEventListener('keydown', (event) => {
  if (frame.classList.contains('large')) return;
  if (event.key === 'ArrowLeft') move(-1);
  if (event.key === 'ArrowRight') move(1);
});
zoom.addEventListener('click', () => setZoom(!frame.classList.contains('large')));
image.addEventListener('click', (event) => {
  const x = event.offsetX / image.width;
  const y = event.offsetY / image.height;
  setZoom(!frame.classList.contains('large'));
  frame.scrollTo(x * image.width - frame.clientWidth / 2, y * image.height - frame.clientHeight / 2);
});
