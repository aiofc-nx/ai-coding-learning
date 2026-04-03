#!/usr/bin/env node
/**
 * 简易网页抓取：请求目标网页，抽取标题、meta 与正文纯文本，写入 Markdown。
 *
 * 默认抓取 [shadcn/ui 文档首页](https://ui.shadcn.com/docs)。
 *
 *   pnpm web-crawler
 *   pnpm web-crawler -- --url https://ui.shadcn.com/docs/installation --out ./notes.md
 */

import * as fs from "node:fs";
import * as path from "node:path";

const DEFAULT_URL = "https://ui.shadcn.com/docs";
const DEFAULT_OUT = path.join("docs", "shadcn-ui-docs-snapshot.md");

/** 对常见 HTML 实体做解码（不引入额外依赖） */
function decodeBasicEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)));
}

function extractTitle(html: string): string {
  const m = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return m ? decodeBasicEntities(m[1].trim()) : "Untitled";
}

function extractMetaDescription(html: string): string | null {
  const patterns = [
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
    /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m) return decodeBasicEntities(m[1].trim());
  }
  return null;
}

/** 优先取 <main> 内 HTML，减少侧栏/脚本的噪音 */
function sliceMainOrBody(html: string): string {
  const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  if (main) return main[1];
  const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (body) return body[1];
  return html;
}

/** 去掉 script/style 等后剥标签，得到可读纯文本 */
function htmlToPlainText(fragment: string): string {
  let s = fragment
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
  s = s.replace(/<\/(p|div|section|article|header|footer|li|tr|h[1-6]|br)\s*>/gi, "\n");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeBasicEntities(s);
  s = s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  s = s.replace(/[ \t]{2,}/g, " ");
  return s.trim();
}

function parseArgs(): { url: string; out: string } {
  const argv = process.argv.slice(2);
  let url = DEFAULT_URL;
  let out = DEFAULT_OUT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--url" && argv[i + 1]) {
      url = argv[++i];
    } else if (argv[i] === "--out" && argv[i + 1]) {
      out = argv[++i];
    } else if (argv[i] === "-h" || argv[i] === "--help") {
      console.log(`用法: pnpm web-crawler -- [--url <url>] [--out <path>]

  默认 URL: ${DEFAULT_URL}
  默认输出: ${DEFAULT_OUT}`);
      process.exit(0);
    }
  }
  return { url, out };
}

export class DocsSnapshotCrawler {
  constructor(private readonly pageUrl: string) {}

  async fetchHtml(): Promise<string> {
    const res = await fetch(this.pageUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; demo1-web-crawler/1.0; +https://github.com/)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}: ${this.pageUrl}`);
    }
    return res.text();
  }

  buildMarkdown(html: string): string {
    const title = extractTitle(html);
    const description = extractMetaDescription(html);
    const fragment = sliceMainOrBody(html);
    const plain = htmlToPlainText(fragment);

    const lines = [
      `# ${title}`,
      "",
      `- **来源**: ${this.pageUrl}`,
      `- **抓取时间 (UTC)**: ${new Date().toISOString()}`,
      "",
      "## 官方摘要 (meta description)",
      "",
      description ?? "_（页面未提供 meta description）_",
      "",
      "## 页面正文（纯文本摘录）",
      "",
      "以下为从页面主体区域解析得到的文本，结构与网页导航/标题一致，便于离线查阅。",
      "",
      plain,
      "",
      "---",
      "",
      "说明：本文件由 `demo1/src/web-crawler.ts` 自动生成，仅反映抓取时刻的公开页面内容。完整交互式文档请以 [shadcn/ui 文档](https://ui.shadcn.com/docs) 为准。",
      "",
    ];
    return lines.join("\n");
  }

  async run(outputPath: string): Promise<void> {
    const html = await this.fetchHtml();
    const md = this.buildMarkdown(html);
    const abs = path.resolve(process.cwd(), outputPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, md, "utf8");
    console.log(`已写入: ${abs}`);
  }
}

async function main() {
  const { url, out } = parseArgs();
  const crawler = new DocsSnapshotCrawler(url);
  await crawler.run(out);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
