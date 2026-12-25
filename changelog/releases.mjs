const endpoint = "https://api.github.com/repos/xohmai/artkeep/releases";

export async function fetchReleases(request = fetch) {
  const releases = new Map();
  const signal = AbortSignal.timeout(10000);
  // 保留 GitHub 的顺序。补发旧版本时 published_at 可能比新版更晚。
  for (let page = 1; ; page++) {
    const response = await request(`${endpoint}?per_page=100&page=${page}`, {
      headers: { Accept: "application/vnd.github.html+json" },
      signal,
    });
    if (!response.ok) throw new Error(`GitHub Releases HTTP ${response.status}`);
    for (const release of await response.json()) {
      if (release.draft || release.prerelease || !release.published_at) continue;
      const { tag_name: tag, name, published_at: published, body_html: html } = release;
      if (!tag || !Number.isFinite(Date.parse(published)) || html === undefined) {
        throw new Error("GitHub 返回的发布数据不完整");
      }
      releases.set(tag, { tag, title: name && name !== tag ? name : "", published, html: html || "" });
    }
    if (!response.headers.get("link")?.includes('rel="next"')) break;
  }
  if (!releases.size) throw new Error("未获取到正式版本");
  return [...releases.values()];
}
