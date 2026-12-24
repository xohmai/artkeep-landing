// 落地页可能运行在预览环境，不能据此推断用户的 Artkeep 服务地址。
export function parseServer(value) {
  const raw = value.trim();
  if (!raw) return "";
  // 仅接受站点根地址。拒绝带凭证、分享路径和查询参数的链接，不把它们写入指令。
  if (!/^https?:\/\/[a-z0-9.[\]:_-]+\/?$/i.test(raw)) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

export function agentPrompt(server) {
  const target = server
    ? `用 artkeep login --server ${server} 发起登录`
    : "先向我确认 Artkeep 站点地址，再用 artkeep login --server 指定该地址";
  return `请按需安装 npm 包 artkeep，核对已有连接，如需登录则${target}，由我在浏览器授权后用 artkeep whoami 和 artkeep list --limit 1 只读验证，仅返回站点和账号。`;
}

export function loginCommand(server) {
  const login = server
    ? `artkeep login --server '${server}'`
    : `printf 'Artkeep URL: ' && read -r server && [ -n "$server" ] &&\n  artkeep login --server "$server"`;
  return `npm install -g artkeep &&\n${login} &&\n  artkeep whoami`;
}

export const mcpConfig = JSON.stringify({ mcpServers: { artkeep: { command: "artkeep", args: ["mcp"] } } }, null, 2);
export const skillCommand = "npx skills add xohmai/artkeep";
