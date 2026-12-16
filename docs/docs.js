'use strict';

const sidebar = document.querySelector('.docs-sidebar');
const menu = document.querySelector('#docs-nav');
const drawer = document.querySelector('#contents-drawer');
const openButton = document.querySelector('#contents-toggle');
const currentTitle = openButton.querySelector('span');
const pageTitle = currentTitle.textContent;
const header = document.querySelector('.docs-header');
const toc = [...menu.querySelectorAll('.docs-toc a')];
const headings = toc.map(link => document.getElementById(link.getAttribute('href').slice(1)));
let active = -1;

// Scroll only the menu if the current link leaves its visible region. Calling
// scrollIntoView here would also move the document and fight the reader.
function keepVisible(container, link, inset = 0) {
  const bounds = container.getBoundingClientRect();
  const { top, bottom } = link.getBoundingClientRect();
  if (top < bounds.top + inset) container.scrollTop += top - bounds.top - inset - 12;
  else if (bottom > bounds.bottom) container.scrollTop += bottom - bounds.bottom + 12;
}

function markSection() {
  const line = header.offsetHeight + 44;
  let next = Math.max(0, headings.findLastIndex(heading => heading.getBoundingClientRect().top <= line));
  if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2) {
    // Several short sections can share the final viewport. Respect an explicit jump.
    const target = headings.indexOf(document.querySelector('.docs-body :target'));
    next = target >= next ? target : headings.length - 1;
  }
  if (next === active) return;
  toc[active]?.removeAttribute('aria-current');
  active = next;
  toc[active].setAttribute('aria-current', 'location');
  currentTitle.textContent = active ? toc[active].textContent : pageTitle;
  revealLocation();
}

function revealLocation() {
  if (!sidebar.clientHeight) return;
  const outline = toc[active].parentElement;
  keepVisible(outline.scrollHeight > outline.clientHeight ? outline : sidebar, toc[active]);
}

function closeDrawer() {
  if (!drawer.open) return;
  drawer.close();
  sidebar.append(menu);
  openButton.setAttribute('aria-expanded', 'false');
  revealLocation();
}
openButton.addEventListener('click', () => {
  drawer.append(menu);
  drawer.showModal();
  openButton.setAttribute('aria-expanded', 'true');
  drawer.scrollTop = 0;
  keepVisible(drawer, toc[active], drawer.querySelector('.drawer-bar').offsetHeight);
});
drawer.querySelector('button').addEventListener('click', closeDrawer);
drawer.addEventListener('cancel', event => {
  event.preventDefault();
  closeDrawer();
});
drawer.addEventListener('click', event => {
  if (event.target === drawer && event.clientX >= drawer.getBoundingClientRect().right) closeDrawer();
});
menu.addEventListener('click', event => {
  if (event.target.closest('a')) closeDrawer();
});
matchMedia('(max-width: 880px)').addEventListener('change', closeDrawer);
for (const event of ['scroll', 'resize', 'hashchange', 'pageshow']) {
  window.addEventListener(event, markSection, { passive: true });
}
window.addEventListener('resize', revealLocation);
document.fonts.ready.then(() => { markSection(); revealLocation(); });
markSection();

// Keep keyboard access to wide tables and code, without extra stops when they fit.
const scrollAreas = document.querySelectorAll('.table-wrap, .code pre');
function updateTabStops() {
  for (const area of scrollAreas) {
    if (area.scrollWidth > area.clientWidth) area.tabIndex = 0;
    else area.removeAttribute('tabindex');
  }
}
window.addEventListener('resize', updateTabStops);
document.fonts.ready.then(updateTabStops);
