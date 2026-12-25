import { writeFile } from "node:fs/promises";
import { fetchReleases } from "../changelog/releases.mjs";

const releases = await fetchReleases();
await writeFile(new URL("../changelog/snapshot.json", import.meta.url), JSON.stringify(releases, null, 2) + "\n");
console.log(`已同步 ${releases.length} 个正式版，最新为 ${releases[0].tag}`);
