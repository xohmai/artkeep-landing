import { fetchReleases } from "./releases.mjs";

const status = document.querySelector("#status");
const layout = document.querySelector(".history");
const directory = layout.querySelector("nav");
const select = layout.querySelector("select");
const search = layout.querySelector("input");
const empty = layout.querySelector(".empty");
const list = layout.querySelector(".releases");
const template = document.querySelector("#release");
const date = new Intl.DateTimeFormat("zh-CN", { dateStyle: "long", timeZone: "Asia/Shanghai" });
let entries = [];
let current;

// 只复制发布说明需要的排版和 HTTPS 链接，不挂载远端 HTML 或属性。
const allowed = new Set("p h3 h4 ul ol li strong em del a code pre blockquote br hr table thead tbody tr th td".split(" "));
function appendNotes(parent, html) {
  const source = document.createElement("template");
  source.innerHTML = html;
  function copy(from, to) {
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        to.append(node.data);
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || node.matches("script,style,iframe,svg,object")) continue;
      const tag = node.matches("h1,h2") ? "h3" : node.localName;
      if (!allowed.has(tag)) {
        copy(node, to);
        continue;
      }
      const element = document.createElement(tag);
      if (tag === "a") {
        const href = node.getAttribute("href");
        if (/^https:\/\//i.test(href)) element.href = href;
      }
      copy(node, element);
      to.append(element);
    }
  }
  copy(source.content, parent);
}

function makeEntry({ tag, title, published, html }, index) {
  const article = template.content.firstElementChild.cloneNode(true);
  article.id = /^v\d/.test(tag) ? tag : `release-${tag}`;
  const anchor = article.querySelector("h2 a");
  anchor.href = `#${encodeURIComponent(article.id)}`;
  anchor.textContent = tag;
  article.querySelector("span").hidden = index !== 0;
  const time = article.querySelector("time");
  time.dateTime = published;
  time.textContent = date.format(new Date(published));
  const original = article.querySelector(".original");
  original.href = `https://github.com/xohmai/artkeep/releases/tag/${encodeURIComponent(tag)}`;
  original.setAttribute("aria-label", `在 GitHub 查看 ${tag}`);
  const notes = article.querySelector(".notes");
  appendNotes(notes, html);
  const first = notes.firstElementChild;
  if (first?.matches("p,h3,h4") && first.textContent.trim() === tag) first.remove();
  if (title && notes.firstElementChild?.textContent.trim() !== title) {
    const heading = document.createElement("h3");
    heading.textContent = title;
    notes.prepend(heading);
  }
  if (!notes.textContent.trim()) notes.textContent = "此版本未附更新说明。";

  const link = document.createElement("a");
  link.href = anchor.hash;
  link.textContent = tag;
  const stamp = document.createElement("small");
  stamp.textContent = time.textContent.replace(/年|月/g, ".").replace("日", "");
  link.append(stamp);
  const option = new Option(tag, anchor.hash);
  return { article, link, option, text: `${tag} ${notes.textContent}`.toLowerCase() };
}

function highlight() {
  const offset = select.offsetWidth ? select.getBoundingClientRect().bottom + 40 : 60;
  const atEnd = window.scrollY > 0 && window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
  let active;
  for (const item of entries) {
    if (item.article.hidden) continue;
    if (!atEnd && active && item.article.getBoundingClientRect().top > offset) break;
    active = item;
  }
  if (!active || current === active) return;
  current?.link.removeAttribute("aria-current");
  current = active;
  current.link.setAttribute("aria-current", "location");
  select.value = current.link.hash;
  if (directory.scrollHeight > directory.clientHeight) {
    directory.scrollTop = current.link.offsetTop - directory.clientHeight / 2;
  }
}

function filter() {
  const query = search.value.trim().toLowerCase();
  const options = [];
  for (const { article, link, option, text } of entries) {
    article.hidden = link.hidden = !text.includes(query);
    if (!article.hidden) options.push(option);
  }
  select.replaceChildren(...options);
  empty.hidden = options.length > 0;
  select.hidden = !options.length;
  current?.link.removeAttribute("aria-current");
  current = null;
  highlight();
}

function showTarget() {
  const target = entries.find(({ link }) => link.hash === location.hash);
  if (!target) return;
  if (target.article.hidden) {
    search.value = "";
    filter();
  }
  target.article.scrollIntoView();
  highlight();
}

function render(releases) {
  entries = releases.map(makeEntry);
  directory.replaceChildren(...entries.map(({ link }) => link));
  list.replaceChildren(...entries.map(({ article }) => article));
  layout.hidden = false;
  status.hidden = true;
  filter();
  showTarget();
}

function applySearch() {
  if (location.hash) window.history.replaceState(null, "", location.pathname + location.search);
  filter();
  if (layout.getBoundingClientRect().top < 0) layout.scrollIntoView();
}
search.addEventListener("input", applySearch);
empty.querySelector("button").addEventListener("click", () => {
  search.value = "";
  applySearch();
  search.focus();
});
select.addEventListener("change", () => {
  if (location.hash === select.value) showTarget();
  else location.hash = select.value;
});
window.addEventListener("hashchange", showTarget);
window.addEventListener("scroll", highlight, { passive: true });
window.addEventListener("resize", highlight);

async function load() {
  const key = "artkeep-releases-v1";
  let previous;
  try {
    const cache = JSON.parse(localStorage.getItem(key));
    if (cache?.releases?.length) {
      render(cache.releases);
      previous = cache.releases;
      const missingTarget = location.hash && !entries.some(({ link }) => link.hash === location.hash);
      if (!missingTarget && Date.now() - cache.saved < 3600000) return;
    }
  } catch {}
  if (!previous) {
    try {
      const snapshot = await (await fetch("./snapshot.json")).json();
      render(snapshot);
      previous = snapshot;
    } catch {}
  }
  try {
    const releases = await fetchReleases();
    if (JSON.stringify(previous) !== JSON.stringify(releases)) render(releases);
    try {
      localStorage.setItem(key, JSON.stringify({ saved: Date.now(), releases }));
    } catch {}
  } catch {
    status.textContent = previous
      ? "暂时无法连接 GitHub，当前显示本地保存的版本记录。"
      : "暂时无法加载版本记录，请通过上方的 GitHub Releases 查看。";
    status.hidden = false;
  }
}
load();
