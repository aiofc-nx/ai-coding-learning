# Skills 目录说明

本目录属于 **`ai-coding-learning/concepts`** 学习项目：存放供 **`src/llm-skills.ts`** 读取的 **技能说明（Markdown）**，演示「按需把技能文档注入 LLM 上下文」的极简流程。

更一般的概念与机制见：**[docs/skills-concept.md](../docs/skills-concept.md)**。

---

## 本目录里有什么

| 文件 | 作用 |
|------|------|
| `default.md` | 未命中任何专用触发词时使用：通用回答；若问「llm-skills 在做什么」可按「路由 + 注入 system + Ollama」说明，不要求用户贴源码。 |
| `summarize.md` | **摘要**技能：3～5 条要点、不编造。 |
| `step-by-step.md` | **分步说明**技能：有序步骤、每步简短可执行、可附「接下来你可以…」。 |

触发词与选用逻辑在代码里维护：**[src/llm-skills.ts](../src/llm-skills.ts)** 中的 `SKILL_REGISTRY`（子串匹配，**先匹配 `summarize`，再匹配 `step-by-step`**）。

---

## 运行机制（与本项目对应）

1. 在 **`concepts`** 包根目录下执行 `pnpm llm-skills`（见 `package.json` 的 `llm-skills` 脚本）。  
2. 程序用 `process.cwd()` 拼接 **`skills/`**，读取上表中的 `.md`。  
3. 根据用户整段问题是否包含注册表里的 **触发子串**，选一个技能文件；若无匹配则读 **`default.md`**。  
4. 将技能全文拼进 **Ollama `chat` 的 `system`**，再带上用户问题发 **一轮** 请求（本示例**无** tool calling）。

依赖：**本机已启动 Ollama**（默认 `http://localhost:11434`），可选环境变量 **`OLLAMA_MODEL`**、**`OLLAMA_HOST`**。

---

## 怎样提问才能命中对应 Skill

规则：**整段话里出现下列任意一个词**（英文触发词大小写不敏感），即选用对应技能。

### 摘要 → `summarize.md`

- 中文：**摘要**、**总结**、**概括**、**概要**  
- 英文：**summarize**

```bash
cd concepts
pnpm llm-skills -- 请总结下面这段话的主要观点：……
pnpm llm-skills -- 请帮我概括这段文字在说什么
```

### 分步说明 → `step-by-step.md`

- 中文：**步骤**、**一步步**、**分步**  
- 英文：**step by step**、**how to**

```bash
pnpm llm-skills -- 一步步教我如何在 concepts 里运行 llm-skills
pnpm llm-skills -- 分步说明如何配置 OLLAMA_MODEL
```

### 默认 → `default.md`

问题里**没有**命中上述任一触发词时使用（例如一般问答、或内置无参演示问法）。

### 使用注意

1. **登记顺序**：`summarize` 在代码里排在 **`step-by-step` 之前**。一句话里同时出现「总结」和「步骤」时，会优先走 **摘要**。需要分步时多用「一步步 / 分步 / how to」，少用「总结」。  
2. **npm**：`npm run llm-skills -- 你的完整问题`（`--` 勿漏）。  
3. **摘要**：请把待摘要**原文**写进同一条问题。  
4. **工作目录**：请在 **`concepts`** 下运行，以便正确解析相对路径 **`skills/`**。

---

## 如何扩展技能

1. 在本目录新增 `xxx.md`，写好约束与步骤说明。  
2. 在 **`src/llm-skills.ts`** 的 `SKILL_REGISTRY` 中增加一项：`id`、`file`、`triggers[]`。  
3. 重新运行 `pnpm llm-skills` 验证触发词是否按预期命中。

本示例的匹配器仅为教学用 **子串包含**；生产环境可换成向量检索、分类模型或显式命令（如 `/skill summarize`）。

---

## 与仓库内其他文档的关系

| 文档 | 内容 |
|------|------|
| [docs/skills-concept.md](../docs/skills-concept.md) | Skills 通用概念、与规则 / tool-call / MCP 的区别 |
| [docs/llm-agent-concept.md](../docs/llm-agent-concept.md) | Agent 与 tool-call 等 |
| [docs/llm-tool-calling.md](../docs/llm-tool-calling.md) | 工具调用与 MCP |

Cursor / Claude 等编辑器里的 **Agent Skills** 加载方式与路径约定可能不同；本目录仅对应 **本仓库 `llm-skills` 示例**。
