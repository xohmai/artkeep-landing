import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fetchReleases } from "../changelog/releases.mjs";

const release = {
  tag_name: "v1.0.1",
  name: "v1.0.1",
  published_at: "2026-12-19T18:13:00Z",
  body_html: "<p>更新说明</p>",
};

test("沿用 GitHub 的发布顺序，翻页、去重并过滤草稿和预发布版", async () => {
  let page = 0;
  const result = await fetchReleases(async (url, { headers }) => {
    assert.equal(url, `https://api.github.com/repos/xohmai/artkeep/releases?per_page=100&page=${++page}`);
    assert.equal(headers.Accept, "application/vnd.github.html+json");
    if (page === 1) {
      return Response.json([
        { ...release, prerelease: true, tag_name: "v2.0.0-beta" },
        { ...release, draft: true, tag_name: "v1.0.2" },
        release,
      ], { headers: { Link: '<https://api.github.com/page2>; rel="next"' } });
    }
    return Response.json([release, {
      ...release, tag_name: "v1.0.0", name: "首次发布", published_at: "2026-12-20T00:00:00Z", body_html: null,
    }]);
  });
  assert.deepEqual(result, [
    { tag: "v1.0.1", title: "", published: release.published_at, html: release.body_html },
    { tag: "v1.0.0", title: "首次发布", published: "2026-12-20T00:00:00Z", html: "" },
  ]);
});

test("限流、空结果、响应异常或翻页失败时拒绝覆盖本地记录", async () => {
  await assert.rejects(fetchReleases(() => new Response(null, { status: 403 })), /403/);
  await assert.rejects(fetchReleases(() => Response.json([])), /正式版本/);
  await assert.rejects(fetchReleases(() => Response.json([{ ...release, body_html: undefined }])), /不完整/);
  await assert.rejects(fetchReleases((url) => url.endsWith("page=1")
    ? Response.json([release], { headers: { Link: '<page2>; rel="next"' } })
    : new Response(null, { status: 502 })), /502/);
});

test("静态快照包含可显示的正式版且版本号唯一", () => {
  const snapshot = JSON.parse(readFileSync(new URL("../changelog/snapshot.json", import.meta.url), "utf8"));
  assert.ok(snapshot.length > 0);
  assert.equal(new Set(snapshot.map((item) => item.tag)).size, snapshot.length);
  for (const item of snapshot) {
    assert.ok(item.tag && Number.isFinite(Date.parse(item.published)));
    assert.equal(typeof item.html, "string");
  }
});
