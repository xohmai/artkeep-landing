import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { agentPrompt, loginCommand, mcpConfig, skillCommand } from "../setup.mjs";

const site = new URL("../", import.meta.url);
const pages = ["index.html", "docs/index.html", "changelog/index.html"];
const read = (name) => readFileSync(new URL(name, site), "utf8");

for (const name of pages) {
  const html = read(name);
  test(`${name} 使用相对路径，站内目标与锚点存在`, () => {
    const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]);
    assert.equal(ids.length, new Set(ids).size, "页面 ID 必须唯一");
    for (const [, link] of html.matchAll(/\b(?:href|src|srcset)="([^"]+)"/g)) {
      if (link.startsWith("https://github.com/xohmai/artkeep")) continue;
      assert.doesNotMatch(link, /^(?:\/|\w+:)/);
      const target = new URL(link, new URL(name, site));
      if (target.pathname.endsWith("/")) target.pathname += "index.html";
      assert.ok(target.href.startsWith(site.href) && existsSync(target), link);
      if (target.hash) assert.ok(read(target).includes(`id="${target.hash.slice(1)}"`), link);
    }
    for (const [, path] of html.matchAll(/data-image="([^"]+)"/g)) {
      for (const suffix of ["dark", "light", "mobile-dark", "mobile-light"]) {
        const image = `${path}-${suffix}.webp`;
        assert.ok(existsSync(new URL(image, new URL(name, site))), image);
      }
    }
  });
  if (name === "changelog/index.html") continue;
  test(`${name} 静态接入说明与复制内容一致`, () => {
    const text = html.replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&#x27;", "'");
    assert.ok(text.replace(/\s+/g, " ").includes(agentPrompt("")));
    for (const command of [loginCommand(""), skillCommand, mcpConfig]) assert.ok(text.includes(command), command);
  });
}

test("快速开始只引导用户到自己的站点，支持部署与案例分流", () => {
  const docs = read("docs/index.html");
  assert.match(docs, /href="#upload">查看上传步骤/);
  assert.match(docs, /href="#deploy">部署 Artkeep/);
  assert.match(docs, /href="#orders">查看使用案例/);
  for (const page of pages)
    assert.doesNotMatch(read(page), /进入工件库|登录本站|127\.0\.0\.1|href="[^"#]*(?:publish|login)"/);
});
