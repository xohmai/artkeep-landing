// 从本项目的 node_modules 解析依赖；找不到时回退到 MODULES_DIR 指向的目录。
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const importFrom = async (name) => {
  try {
    return await import(name);
  } catch (err) {
    if (err.code !== 'ERR_MODULE_NOT_FOUND' || !process.env.MODULES_DIR) throw err;
    // 让 Node 解析嵌套的 node/default 等条件导出。
    const from = createRequire(join(resolve(process.env.MODULES_DIR), 'loader.cjs'));
    return import(pathToFileURL(from.resolve(name)).href);
  }
};
