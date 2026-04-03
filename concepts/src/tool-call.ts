/**
 * 工具调用示例：用户指定 .md 文件名，由本地 Ollama 生成正文并调用工具写入磁盘。
 *
 * 用法（在 demo1 目录下）:
 *   pnpm tool-call notes.md
 *   npm run tool-call -- notes.md   （npm 必须把参数写在 -- 后面）
 *   不传参数时：若在终端会提示输入文件名。
 *
 * 需要支持 tool calling 的模型（如 llama3.2、qwen2.5 等），可通过环境变量覆盖：
 *   OLLAMA_MODEL=llama3.2 pnpm tool-call readme.md
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline/promises";
import { stdin as stdinStream, stdout as stdoutStream } from "node:process";
import type { Message, Tool } from "ollama";
import { Ollama } from "ollama";

/** 对话模型；可用环境变量 OLLAMA_MODEL 覆盖（须支持 tool calling） */
const DEFAULT_MODEL = process.env.OLLAMA_MODEL ?? "qwen3:4b";
/** Ollama HTTP API 地址，默认本机；可用 OLLAMA_HOST 覆盖 */
const DEFAULT_HOST = process.env.OLLAMA_HOST ?? "http://localhost:11434";

/** 暴露给模型的唯一工具：将 Markdown 写入磁盘（schema 供 Ollama 生成 function call） */
const tools: Tool[] = [
  {
    type: "function",
    function: {
      name: "write_markdown_file",
      description:
        "将 Markdown 正文写入本地文件。创建用户要求的 .md 文件时必须调用此工具。",
      parameters: {
        type: "object",
        properties: {
          filename: {
            type: "string",
            description: "相对当前工作目录的文件名，须以 .md 结尾",
          },
          content: {
            type: "string",
            description: "完整的 Markdown 文件内容",
          },
        },
        required: ["filename", "content"],
      },
    },
  },
];

/** 去掉首尾空白；若无 .md 后缀则自动补上 */
function ensureMdFilename(raw: string): string {
  const t = raw.trim();
  if (!t) {
    throw new Error("文件名不能为空");
  }
  return t.endsWith(".md") ? t : `${t}.md`;
}

/** 将路径限制在当前工作目录内，禁止跳出目录 */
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

/**
 * 统一解析模型返回的 tool 参数：可能是 JSON 字符串或已解析对象。
 * 解析失败或类型不符时返回空对象，由调用方校验必填字段。
 */
function parseToolArgs(raw: unknown): Record<string, unknown> {
  if (raw == null) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof raw === "object") {
    return raw as Record<string, unknown>;
  }
  return {};
}

/**
 * 执行 write_markdown_file：校验 filename 与 CLI 指定路径一致、路径安全后写入。
 * 返回 JSON 字符串，供以 role: tool 的消息回传给模型。
 */
function writeMarkdownTool(
  cwd: string,
  cliTarget: string,
  args: Record<string, unknown>,
): string {
  const content = String(args.content ?? "");
  const modelName = String(args.filename ?? "").trim();
  if (!modelName) {
    return JSON.stringify({
      ok: false,
      error: `缺少 filename，请使用与用户一致的路径：${cliTarget}`,
    });
  }
  try {
    const cliAbs = resolveSafeMarkdownPath(cwd, cliTarget);
    const modelAbs = resolveSafeMarkdownPath(cwd, ensureMdFilename(modelName));
    if (path.normalize(modelAbs) !== path.normalize(cliAbs)) {
      return JSON.stringify({
        ok: false,
        error: `filename 必须与用户指定路径完全一致，请使用：${cliTarget}`,
      });
    }
    fs.mkdirSync(path.dirname(cliAbs), { recursive: true });
    fs.writeFileSync(cliAbs, content, "utf8");
    return JSON.stringify({ ok: true, path: cliAbs });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return JSON.stringify({ ok: false, error: msg });
  }
}

/** 非 TTY（如管道输入）时返回 null；否则提示用户输入要创建的文件名 */
async function readFilenameInteractively(): Promise<string | null> {
  if (!stdinStream.isTTY) {
    return null;
  }
  const rl = readline.createInterface({
    input: stdinStream,
    output: stdoutStream,
  });
  try {
    const line = await rl.question("要创建的 .md 文件名（可不含扩展名）: ");
    const t = line.trim();
    return t.length > 0 ? t : null;
  } finally {
    rl.close();
  }
}

/** 构造 Ollama 客户端并探测连通性；连不上则打印提示并 exit(1) */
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

async function main() {
  // 1) 解析目标文件名：CLI 参数 → 无则交互询问 → 仍无则报错退出
  let rawName = process.argv[2]?.trim() ?? "";
  if (!rawName) {
    rawName = (await readFilenameInteractively()) ?? "";
  }
  if (!rawName) {
    console.error("用法: pnpm tool-call <文件名.md>");
    console.error("  或: npm run tool-call -- notes.md   （npm 参数须放在 -- 之后）");
    console.error("也可直接运行后按提示输入文件名（需交互式终端）。");
    process.exit(1);
  }

  const cwd = process.cwd();
  const userFile = ensureMdFilename(rawName);
  const model = DEFAULT_MODEL;
  const client = await createClient(DEFAULT_HOST);

  // 2) 首轮 system + user：约束模型必须调用工具，且 filename 与用户指定一致
  const messages: Message[] = [
    {
      role: "system",
      content:
        "你是文档助手。用户会给出要创建的 Markdown 文件名。你必须调用 write_markdown_file：filename 与用户给出的文件名（含路径）一致，content 为完整 Markdown。不要只回复文字而不调用工具。",
    },
    {
      role: "user",
      content: `请创建 Markdown 文件「${userFile}」。根据文件名推断用途并撰写合适正文（可含标题、列表、简短说明等）。完成后必须通过 write_markdown_file 写入磁盘。`,
    },
  ];

  // 多轮：模型可能先思考再调工具，或一次多 tool call；上限防止死循环
  const maxRounds = 8;
  let wrotePath: string | null = null;

  for (let round = 0; round < maxRounds; round++) {
    const res = await client.chat({
      model,
      messages,
      tools,
      stream: false,
    });

    const assistantMsg = res.message;
    messages.push(assistantMsg);

    const calls = assistantMsg.tool_calls;
    // 本轮无 tool call：若已有成功写入则结束；否则视为失败（可能模型不支持 tools）
    if (!calls?.length) {
      if (assistantMsg.content?.trim()) {
        console.log(assistantMsg.content.trim());
      }
      if (!wrotePath) {
        console.error(
          "\n未执行写入。若模型不支持工具调用，请换用支持 tool 的模型，例如：OLLAMA_MODEL=llama3.2",
        );
        process.exit(1);
      }
      break;
    }

    // 执行每个 tool call，并把结果以 role: tool 追加进 messages，供下一轮模型继续
    for (const call of calls) {
      const name = call.function.name;
      const args = parseToolArgs(call.function.arguments);

      if (name === "write_markdown_file") {
        const resultJson = writeMarkdownTool(cwd, userFile, args);
        const parsed = JSON.parse(resultJson) as { ok?: boolean; path?: string };
        if (parsed.ok && parsed.path) {
          wrotePath = parsed.path;
          console.log(`已写入: ${parsed.path}`);
        } else {
          console.error("工具结果:", resultJson);
        }
        messages.push({
          role: "tool",
          content: resultJson,
          tool_name: name,
        });
      } else {
        const err = JSON.stringify({ ok: false, error: `未知工具: ${name}` });
        messages.push({
          role: "tool",
          content: err,
          tool_name: name,
        });
      }
    }
  }

  if (wrotePath) {
    console.log("完成。");
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
