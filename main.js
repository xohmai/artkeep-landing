'use strict';

// The saved preference has already been applied before first paint.
const themeButton = document.querySelector('#theme-toggle');
const root = document.documentElement;
function applyTheme(theme) {
  const light = theme === 'light';
  root.dataset.theme = light ? 'light' : 'dark';
  const label = light ? '切换至深色模式' : '切换至浅色模式';
  themeButton.setAttribute('aria-label', label);
  themeButton.title = label;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--page').trim();
  document.querySelector('link[rel="icon"]').href = light ? 'assets/favicon-light.svg' : 'assets/favicon.svg';
}
applyTheme(root.dataset.theme);
themeButton.addEventListener('click', () => {
  applyTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
  try {
    localStorage.setItem('artkeep-theme', root.dataset.theme);
  } catch { /* Storage may be unavailable in private or embedded browsers. */ }
});
window.addEventListener('storage', (event) => {
  if (event.key === 'artkeep-theme' || event.key === null) applyTheme(event.newValue);
});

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
  const section = document.getElementById(hash.slice(1))?.closest('details');
  if (section) section.open = true;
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
const frame = viewer.querySelector('.viewer-image');
const image = frame.querySelector('img');
const zoom = viewer.querySelector('.zoom');
let group;
let current;

function selectStep(step) {
  steps.querySelector('[aria-current]')?.removeAttribute('aria-current');
  step.setAttribute('aria-current', 'step');
  screenLink.href = step.href;
  screenImage.src = step.href;
  screenImage.alt = step.querySelector('strong').textContent;
}

function setZoom(enlarged) {
  frame.classList.toggle('large', enlarged);
  zoom.setAttribute('aria-pressed', String(enlarged));
  zoom.setAttribute('aria-label', enlarged ? '缩小截图' : '放大截图');
  frame.scrollTo(0, 0);
}

function showSample(link) {
  group = [...link.parentElement.querySelectorAll('.sample')];
  current = group.indexOf(link);
  const title = link.dataset.title || link.querySelector('strong').textContent;
  const caption = link.dataset.caption || link.querySelector('span').textContent;
  viewer.querySelector('h2').textContent = title;
  viewer.querySelector('p').textContent = caption;
  const controls = viewer.querySelector('.viewer-controls');
  controls.hidden = group.length <= 1;
  controls.querySelector('span').textContent = `${current + 1} / ${group.length}`;
  image.src = link.href;
  image.alt = `${title}的界面截图`;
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

document.querySelectorAll('.sample, .screen, #demo').forEach((link) => {
  link.addEventListener('click', (event) => {
    if (!viewer.showModal || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.id === 'demo') showSample(steps.querySelector('.sample'));
    else if (link === screenLink) showSample(steps.querySelector('[aria-current]'));
    else if (steps.contains(link) && !link.hasAttribute('aria-current')) selectStep(link);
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

// Clipboard API on secure origins, selection fallback for local HTTP and file previews.
async function copyCode(code) {
  try {
    await navigator.clipboard.writeText(code.textContent);
  } catch {
    const selection = window.getSelection();
    selection.selectAllChildren(code);
    if (!document.execCommand('copy')) return false;
    selection.removeAllRanges();
  }
  return true;
}
const template = document.querySelector('#copy-button');
document.querySelectorAll('.code').forEach((block) => {
  const button = template.content.firstElementChild.cloneNode(true);
  const status = button.querySelector('span');
  let timer;
  button.addEventListener('click', async () => {
    const ok = await copyCode(block.querySelector('code')).catch(() => false);
    status.textContent = ok ? '已复制' : '请手动复制';
    button.classList.toggle('success', ok);
    clearTimeout(timer);
    timer = setTimeout(() => {
      status.textContent = '';
      button.classList.remove('success');
    }, 1800);
  });
  block.append(button);
});
