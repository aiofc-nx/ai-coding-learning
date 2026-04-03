#!/usr/bin/env node
/**
 * LLM Agent：通过 `DocsSnapshotCrawler`（与 `web-crawler.ts` CLI 相同逻辑）抓取网页并生成 Markdown，
 * 再调用本地 Ollama 将全文译为简体中文，写入指定 .md 文件。
 *
 *   pnpm llm-agent
 *   pnpm llm-agent -- <页面URL> <输出.md>
 *   pnpm llm-agent -- --url <URL> --out <输出.md>
 *
 * 只需普通 chat（无需 tool calling）。环境变量：OLLAMA_MODEL、OLLAMA_HOST。
 * 可选：LLM_AGENT_MAX_INPUT_CHARS — 送入模型的最大字符数（默认 60000），超出则截断并注明。
 *
 * 说明：小模型容易把长文档「概括成几段」而非逐条翻译；已用强约束提示词缓解。
 * 若输出仍明显短于原文，请换更大上下文/更强模型（如 qwen2.5:7b、llama3.2）或缩小单页再译。
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { Message } from "ollama";
import { Ollama } from "ollama";
import { DocsSnapshotCrawler } from "./web-crawler";

const DEFAULT_MODEL = process.env.OLLAMA_MODEL ?? "qwen3:4b";
const DEFAULT_HOST = process.env.OLLAMA_HOST ?? "http://localhost:11434";

const DEFAULT_PAGE_URL = "https://ui.shadcn.com/docs";
const DEFAULT_OUT_FILE = path.join("docs", "shadcn-docs-zh.md");

const MAX_TRANSLATE_CHARS = (() => {
  const n = parseInt(process.env.LLM_AGENT_MAX_INPUT_CHARS ?? "60000", 10);
  return Number.isFinite(n) && n > 1000 ? n : 60000;
})();

function ensureMdFilename(raw: string): string {
  const t = raw.trim();
  if (!t) throw new Error("文件名不能为空");
  return t.endsWith(".md") ? t : `${t}.md`;
}

function resolveSafeMarkdownPath(cwd: string, userRel: string): string {
  const normalized = userRel.replace(/\\/g, "/").trim();
  if (normalized.includes("..")) {
    throw new Error("路径中不允许使用 ..");
  }
  const abs = path.resolve(cwd, normalized);
  const root = path.resolve(cwd);
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (abs !== root && !abs.startsWith(prefix)) {
    throw new Error("路径必须位于当前工作目录下");
  }
  if (!abs.endsWith(".md")) {
    throw new Error("仅允许写入 .md 文件");
  }
  return abs;
}

async function createClient(host: string): Promise<Ollama> {
  const client = new Ollama({ host });
  try {
    await client.list();
  } catch {
    console.error(`无法连接 Ollama：${host}`);
    console.error("请先启动：ollama serve");
    process.exit(1);
  }
  return client;
}

type ParseResult =
  | { kind: "help" }
  | { kind: "run"; pageUrl: string; outFile: string };

function parseArgs(): ParseResult {
  const argv = process.argv.slice(2);
  let pageUrl = "";
  let outFile = "";

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--url" && argv[i + 1]) {
      pageUrl = argv[++i].trim();
    } else if (argv[i] === "--out" && argv[i + 1]) {
      outFile = argv[++i].trim();
    } else if (argv[i] === "-h" || argv[i] === "--help") {
      return { kind: "help" };
    } else if (!argv[i].startsWith("-") && !pageUrl) {
      pageUrl = argv[i].trim();
    } else if (!argv[i].startsWith("-") && pageUrl && !outFile) {
      outFile = argv[i].trim();
    }
  }

  pageUrl = pageUrl || DEFAULT_PAGE_URL;
  outFile = ensureMdFilename(outFile || DEFAULT_OUT_FILE);
  return { kind: "run", pageUrl, outFile };
}

function printHelp(): void {
  console.log(`用法:
  npm run llm-agent / pnpm llm-agent
    默认 URL: ${DEFAULT_PAGE_URL}
    默认输出: ${DEFAULT_OUT_FILE}

  pnpm llm-agent -- <页面URL> <输出.md>
  pnpm llm-agent -- --url <页面URL> --out <输出.md>

流程: web-crawler 同源逻辑抓取 → Markdown → Ollama 译为中文 → 写入文件

环境变量: OLLAMA_MODEL, OLLAMA_HOST, LLM_AGENT_MAX_INPUT_CHARS`);
}

async function main() {
  const parsed = parseArgs();
  if (parsed.kind === "help") {
    printHelp();
    process.exit(0);
  }

  const { pageUrl, outFile } = parsed;
  const cwd = process.cwd();
  const model = DEFAULT_MODEL;
  const outAbs = resolveSafeMarkdownPath(cwd, outFile);

  console.log("[llm-agent] 页面:", pageUrl);
  console.log("[llm-agent] 输出:", outAbs);
  console.log("[llm-agent] 抓取: DocsSnapshotCrawler（web-crawler.ts）");

  const crawler = new DocsSnapshotCrawler(pageUrl);
  const html = await crawler.fetchHtml();
  let snapshotMd = crawler.buildMarkdown(html);
  console.log(`[llm-agent] 快照 Markdown 长度: ${snapshotMd.length} 字符`);

  let truncated = false;
  if (snapshotMd.length > MAX_TRANSLATE_CHARS) {
    truncated = true;
    snapshotMd =
      snapshotMd.slice(0, MAX_TRANSLATE_CHARS) +
      `\n\n---\n\n_（以下已截断；可调大 LLM_AGENT_MAX_INPUT_CHARS 当前上限 ${MAX_TRANSLATE_CHARS}）_`;
    console.warn(
      `[llm-agent] 正文超过 ${MAX_TRANSLATE_CHARS} 字符，已截断后再送翻译`,
    );
  }

  console.log("[llm-agent] 模型:", model, "| Ollama:", DEFAULT_HOST);
  console.log("[llm-agent] 正在连接 Ollama…");
  const client = await createClient(DEFAULT_HOST);
  console.log("[llm-agent] 正在翻译为简体中文（可能需较长时间）…");

  const system = `你是技术文档翻译，工作方式是**逐句、逐段、逐条**把用户给的 Markdown 译成简体中文。

硬性要求（违反任一条即为错误输出）：
1. **禁止概括、缩写、重写**：不能把长列表收成几条或写成「简介 / 通用组件 / 等等」；原文有多少段落、多少行导航名、多少列表项，译文就要有**对应数量**的内容（每条都要译，不可跳过）。
2. **禁止**用「详见上文」「其余略」「以下从略」代替正文；**禁止**自行总结章节大意来代替原文翻译。
3. 输出**仅包含**译后的 Markdown 正文，不要「以下是翻译」等套话。
4. 保留 Markdown 语法：# 标题层级、列表、链接、粗体、行内代码与代码块；URL 一般不改。
5. 专有名词（shadcn/ui、Tailwind、组件英文名如 Accordion）可保留英文或括号注明，但** surrounding 说明文字必须译出**。
6. 若原文某段已是中文，可保持或润色，**不要删除**。`;

  const user =
    `下面是从网页抓取的 Markdown 快照。**请做全文直译/忠实翻译**（不是写摘要）。\n` +
    `每一段、每一个列表项、导航里的每一个名称都要译成中文（组件名可按第 5 条处理），**一行都不可省**。\n\n` +
    `---\n\n` +
    snapshotMd;

  const messages: Message[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  const res = await client.chat({
    model,
    messages,
    stream: false,
  });

  const translated = res.message?.content?.trim();
  if (!translated) {
    console.error("模型未返回正文。");
    process.exit(1);
  }

  const header = [
    `> **来源页面**: ${pageUrl}`,
    `> **抓取与翻译时间 (UTC)**: ${new Date().toISOString()}`,
    `> **模型**: ${model}`,
    `> **抓取方式**: demo1/src/web-crawler.ts（DocsSnapshotCrawler）`,
    truncated ? `> **说明**: 送入模型的快照已截断（上限 ${MAX_TRANSLATE_CHARS} 字符）` : null,
    "",
    "---",
    "",
  ]
    .filter((line): line is string => line != null)
    .join("\n");

  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  fs.writeFileSync(outAbs, header + translated + "\n", "utf8");
  console.log(`[llm-agent] 已写入中文稿: ${outAbs}`);
  console.log("完成。");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
