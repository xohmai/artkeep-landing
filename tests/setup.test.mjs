import assert from "node:assert/strict";
import { test } from "node:test";
import { agentPrompt, loginCommand, mcpConfig, parseServer } from "../setup.mjs";

test("未填站点时，AI 向用户确认，CLI 从终端读取，不依赖预览服务", () => {
  const prompt = agentPrompt("");
  assert.match(prompt, /确认 Artkeep 站点地址/);
  assert.match(loginCommand(""), /read -r server/);
  assert.doesNotMatch(prompt + loginCommand(""), /https?:|localhost|127\.0\.0\.1|agent-setup/);
});

test("仅将用户指定的站点写入接入指令", () => {
  const server = parseServer(" https://FILES.example.org:9443/ ");
  assert.equal(server, "https://files.example.org:9443");
  assert.ok(agentPrompt(server).includes(`artkeep login --server ${server}`));
  assert.ok(loginCommand(server).includes(`artkeep login --server '${server}'`));
  assert.equal(parseServer("http://[::1]:8787"), "http://[::1]:8787");
  assert.deepEqual(JSON.parse(mcpConfig).mcpServers.artkeep, { command: "artkeep", args: ["mcp"] });
});

test("拒绝带凭证、参数、路径或命令片段的地址", () => {
  for (const invalid of [
    "file:///tmp",
    "https://u:p@host",
    "https://host?key=value",
    "https://host/s/demo",
    "https://host#hash",
    "https://host:99999",
    "https://host;echo",
    "https://host\nhelp",
  ]) {
    assert.equal(parseServer(invalid), null);
  }
});
