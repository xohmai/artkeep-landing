import { agentPrompt, loginCommand, parseServer } from "./setup.mjs";

const root = document.documentElement;
const themeButton = document.querySelector(".theme");
const previews = document.querySelectorAll("[data-image]");
const dialog = document.querySelector("dialog");
function applyTheme(theme) {
  root.dataset.theme = theme;
  const label = theme === "light" ? "切换到深色主题" : "切换到浅色主题";
  themeButton.setAttribute("aria-label", label);
  themeButton.title = label;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root)
    .getPropertyValue("--background")
    .trim();
  for (const link of previews) {
    const path = link.dataset.image;
    link.href = `${path}-${theme}.webp`;
    link.querySelector("source").srcset = `${path}-mobile-${theme}.webp`;
    link.querySelector("img").src = link.href;
  }
}
applyTheme(root.dataset.theme || "dark");
themeButton.addEventListener("click", () => {
  applyTheme(root.dataset.theme === "dark" ? "light" : "dark");
  try {
    localStorage.setItem("artkeep-theme", root.dataset.theme);
  } catch {}
});
window.addEventListener("storage", (event) => {
  if (event.key === "artkeep-theme") applyTheme(event.newValue === "light" ? "light" : "dark");
});
for (const link of previews) {
  link.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || !dialog.showModal) return;
    event.preventDefault();
    const image = link.querySelector("img");
    dialog.querySelector("img").src = image.currentSrc || image.src;
    dialog.querySelector("img").alt = image.alt;
    dialog.querySelector("span").textContent = link.getAttribute("aria-label").replace("放大查看", "");
    dialog.showModal();
  });
}
dialog?.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

const menu = document.querySelector(".menu");
const navigation = document.querySelector("#navigation");
function setMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  navigation.classList.toggle("expanded", open);
}
document.addEventListener("click", (event) => {
  if (menu.contains(event.target)) setMenu(!navigation.classList.contains("expanded"));
  else setMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && navigation.classList.contains("expanded")) {
    setMenu(false);
    menu.focus();
  }
});

// 地址只用于在浏览器里拼接命令，不发送给官网或写入本地存储。
const connections = document.querySelectorAll(".connection");
function updateConnection(connection, value) {
  const server = parseServer(value);
  const input = connection.querySelector("input");
  const hint = input.nextElementSibling;
  const prompt = connection.querySelector(".prompt");
  const output = prompt || connection.querySelector(".code");
  if (input.value !== value) input.value = value;
  input.setAttribute("aria-invalid", String(server === null));
  if (!hint.dataset.default) hint.dataset.default = hint.textContent;
  hint.textContent =
    server === null ? "请填写以 http:// 或 https:// 开头的站点根地址，不含路径、凭证或参数。" : hint.dataset.default;
  output.hidden = server === null;
  if (prompt) prompt.querySelector("p").textContent = agentPrompt(server || "");
  else output.querySelector("code").textContent = loginCommand(server || "");
}
for (const connection of connections) {
  updateConnection(connection, connection.querySelector("input").value);
  connection.querySelector("input").addEventListener("input", (event) => {
    for (const item of connections) updateConnection(item, event.target.value);
  });
}
async function copyText(target) {
  try {
    await navigator.clipboard.writeText(target.textContent);
    return true;
  } catch {
    const selection = window.getSelection();
    selection.selectAllChildren(target);
    if (!document.execCommand("copy")) return false;
    selection.removeAllRanges();
    return true;
  }
}
for (const button of document.querySelectorAll(".copy")) {
  const original = button.cloneNode(true);
  let reset;
  button.addEventListener("click", async () => {
    const target = button.parentElement.querySelector("code,p");
    const ok = await copyText(target).catch(() => false);
    button.textContent = ok ? "已复制" : "请手动复制";
    clearTimeout(reset);
    reset = setTimeout(() => button.replaceChildren(...original.cloneNode(true).childNodes), 1600);
  });
}

function setupTabs(section) {
  const tabs = Array.from(section.querySelectorAll("[role=tab]"));
  const next = section.querySelector("#next-step");
  let selected = 0;
  function select(index, writeHash) {
    selected = index;
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.tabIndex = active ? 0 : -1;
      tab.setAttribute("aria-selected", String(active));
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !active;
    });
    for (const note of section.querySelectorAll("[data-note]")) note.hidden = "tab-" + note.dataset.note !== tabs[index].id;
    if (next)
      next.textContent = index === tabs.length - 1 ? "重新演示" : `下一步 · ${tabs[index + 1].lastChild.textContent}`;
    if (writeHash) history.replaceState(null, "", "#" + tabs[index].dataset.anchor);
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(i, true));
    tab.addEventListener("keydown", (event) => {
      const keyIndex = {
        ArrowLeft: (i + tabs.length - 1) % tabs.length,
        ArrowRight: (i + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (keyIndex === undefined) return;
      event.preventDefault();
      select(keyIndex, true);
      tabs[keyIndex].focus();
    });
  });
  next?.addEventListener("click", () => {
    select((selected + 1) % tabs.length, true);
    tabs[selected].focus({ preventScroll: true });
    section.querySelector("[role=tablist]").scrollIntoView({ block: "nearest" });
  });
  function followHash() {
    const hash = location.hash.slice(1);
    const index = tabs.findIndex((tab) => tab.dataset.anchor === hash);
    if (index !== -1 || hash === section.id) select(Math.max(index, 0), false);
  }
  select(0, false);
  followHash();
  window.addEventListener("hashchange", followHash);
}
for (const section of document.querySelectorAll("[data-tabs]")) setupTabs(section);

function setupDocs(sidebar) {
  const links = sidebar.querySelectorAll("a");
  const select = document.querySelector(".select");
  const search = sidebar.querySelector("input");
  const articles = document.querySelectorAll("article");
  function filter() {
    const query = search.value.toLowerCase().trim();
    for (const link of links) link.hidden = !(link.textContent + " " + link.dataset.terms).toLowerCase().includes(query);
    for (const group of sidebar.querySelectorAll("section")) group.hidden = !group.querySelector("a:not([hidden])");
    sidebar.querySelector("[role=status]").hidden = !!sidebar.querySelector("a:not([hidden])");
  }
  function showArticle() {
    const target = document.getElementById(location.hash.slice(1));
    const active = target?.closest("article") || articles[0];
    for (const article of articles) article.hidden = article !== active;
    for (const link of links) {
      if (link.hash === "#" + active.id) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    search.value = "";
    filter();
    select.value = active.id;
    document.title = active.querySelector("h1").textContent + " · Artkeep 使用文档";
    if (target && target !== active && active.contains(target)) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }
  select.addEventListener("change", () => {
    location.hash = select.value;
  });
  search.addEventListener("input", filter);
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!event.ctrlKey && !event.metaKey && link?.hash && link.href === location.href) {
      event.preventDefault();
      showArticle();
    }
  });
  window.addEventListener("hashchange", showArticle);
  showArticle();
}
const sidebar = document.querySelector(".sidebar");
if (sidebar) setupDocs(sidebar);
