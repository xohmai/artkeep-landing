// 从本项目的 node_modules 解析依赖；找不到时回退到 MODULES_DIR 指向的目录。
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const importFrom = async (name) => {
  try {
    return await import(name);
  } catch (err) {
    if (err.code !== 'ERR_MODULE_NOT_FOUND' || !process.env.MODULES_DIR) throw err;
    const dir = resolve(process.env.MODULES_DIR, name);
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    // 优先 ESM 入口，其次 exports 里的 node / import 条件，最后 main
    const dot = pkg.exports?.['.'];
    const entry =
      pkg.module ||
      (typeof dot === 'object' ? dot.node || dot.import || dot.default : dot) ||
      pkg.main ||
      'index.js';
    return import(pathToFileURL(join(dir, entry)).href);
  }
};
