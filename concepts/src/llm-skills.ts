#!/usr/bin/env node
/**
 * Skills 机制示例（教学用）：
 *
 * 1. 在本包根目录的 `skills/` 下放置若干 `.md` 技能说明（类似 SKILL 文档）。
 * 2. 根据用户输入中的**关键词**路由到对应技能（简易版「匹配器」，非生产级）。
 * 3. 将选中的技能全文拼进 **system**，再调用 Ollama 完成一轮 chat。
 *
 * 用法（在本包根目录，即 concepts/ 下）:
 *   pnpm llm-skills
 *   pnpm llm-skills -- 请摘要：长文本……
 *   pnpm llm-skills -- 一步步教我如何在本地安装 Node.js
 *
 * 环境变量: OLLAMA_MODEL, OLLAMA_HOST
 *
 * 详见: docs/skills-concept.md
 * 如何提问以命中技能: skills/README.md
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { Ollama } from "ollama";

const DEFAULT_MODEL = process.env.OLLAMA_MODEL ?? "qwen3:4b";
const DEFAULT_HOST = process.env.OLLAMA_HOST ?? "http://localhost:11434";

/** 技能目录：相对当前工作目录，请在本包根目录（concepts/）下运行 */
const SKILLS_DIR = path.join(process.cwd(), "skills");

type SkillEntry = {
  id: string;
  /** skills 目录下的文件名 */
  file: string;
  /** 命中任一子串即选用该技能（简单演示） */
  triggers: string[];
};

const SKILL_REGISTRY: SkillEntry[] = [
  {
    id: "summarize",
    file: "summarize.md",
    triggers: ["摘要", "summarize", "总结", "概括", "概要"],
  },
  {
    id: "step-by-step",
    file: "step-by-step.md",
    triggers: ["步骤", "一步步", "step by step", "分步", "how to"],
  },
];

function pickSkill(userText: string): SkillEntry | null {
  const lower = userText.toLowerCase();
  for (const skill of SKILL_REGISTRY) {
    for (const t of skill.triggers) {
      if (userText.includes(t) || lower.includes(t.toLowerCase())) {
        return skill;
      }
    }
  }
  return null;
}

function loadSkillMarkdown(skill: SkillEntry | null): { id: string; body: string } {
  const file = skill?.file ?? "default.md";
  const full = path.join(SKILLS_DIR, file);
  if (!fs.existsSync(full)) {
    return {
      id: skill?.id ?? "default",
      body: skill
        ? `（技能文件缺失: ${file}，请检查本包根目录下 skills/）`
        : "",
    };
  }
  return {
    id: skill?.id ?? "default",
    body: fs.readFileSync(full, "utf8"),
  };
}

function parseUserMessage(): string {
  const argv = process.argv.slice(2);
  if (argv[0] === "--") {
    argv.shift();
  }
  const text = argv.join(" ").trim();
  return (
    text ||
    "请用两三句话说明：命令行程序 llm-skills.ts 在做什么？要点包括：从本包根目录的 skills/ 读取哪个 Markdown、如何按用户话里的关键词选用、以及怎样把技能正文放进 Ollama 请求的 system。不需要粘贴源码，按一般 CLI 工具常识描述即可。"
  );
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

async function main() {
  const userMessage = parseUserMessage();
  if (process.argv.slice(2).filter((a) => a !== "--").join(" ").trim() === "") {
    console.log(
      "[llm-skills] 未传用户问题，使用内置演示问法。自定义: pnpm llm-skills -- 你的问题\n",
    );
  }
  const skillMeta = pickSkill(userMessage);
  const { id: skillId, body: skillBody } = loadSkillMarkdown(skillMeta);

  console.log(`[llm-skills] 选用技能: ${skillId} (${skillMeta?.file ?? "default.md"})`);
  console.log(`[llm-skills] 模型: ${DEFAULT_MODEL}\n`);

  const system = [
    "你是命令行助手。若下方包含「技能说明」Markdown，请按其约束与步骤风格回答用户。",
    "",
    "--- 技能说明（已注入 system）---",
    skillBody,
    "--- 以上为技能全文 ---",
  ].join("\n");

  const client = await createClient(DEFAULT_HOST);
  const res = await client.chat({
    model: DEFAULT_MODEL,
    messages: [
      { role: "system", content: system },
      { role: "user", content: userMessage },
    ],
    stream: false,
  });

  const out = res.message?.content?.trim();
  if (!out) {
    console.error("模型未返回内容。");
    process.exit(1);
  }
  console.log(out);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
