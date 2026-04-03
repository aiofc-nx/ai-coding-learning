#!/usr/bin/env node
/**
 * 读取本包 `skills/README.md` 全文并打印到 stdout。
 * 路径相对本文件解析，与当前工作目录无关。
 *
 *   pnpm print-skills-readme
 *   npm run print-skills-readme
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readmePath = path.join(__dirname, "..", "skills", "README.md");

try {
  const text = fs.readFileSync(readmePath, "utf8");
  process.stdout.write(text);
  if (!text.endsWith("\n")) {
    process.stdout.write("\n");
  }
} catch (e) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`无法读取: ${readmePath}\n${msg}`);
  process.exit(1);
}
