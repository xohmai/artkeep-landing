'use strict';

// Shared by the landing page and static documentation, including subpath deployments.
const root = document.documentElement;
const english = root.lang === 'en';
const themeButton = document.querySelector('#theme-toggle');
const assets = new URL('assets/', document.currentScript.src);
function applyTheme(theme) {
  const light = theme === 'light';
  root.dataset.theme = light ? 'light' : 'dark';
  const label = english ? `Switch to ${light ? 'dark' : 'light'} mode` : `切换至${light ? '深' : '浅'}色模式`;
  themeButton.setAttribute('aria-label', label);
  themeButton.title = label;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--page').trim();
  document.querySelector('link[rel="icon"]').href = new URL(light ? 'favicon-light.svg' : 'favicon.svg', assets);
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
  if (block.classList.contains('prompt')) button.setAttribute('aria-label', '复制示例文字');
  const status = button.querySelector('span');
  let timer;
  button.addEventListener('click', async () => {
    const ok = await copyCode(block.querySelector('code')).catch(() => false);
    status.textContent = english ? (ok ? 'Copied' : 'Copy manually') : (ok ? '已复制' : '请手动复制');
    button.classList.toggle('success', ok);
    clearTimeout(timer);
    timer = setTimeout(() => {
      status.textContent = '';
      button.classList.remove('success');
    }, 1800);
  });
  block.append(button);
});
