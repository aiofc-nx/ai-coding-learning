#!/usr/bin/env node
/**
 * 本地 Ollama 对话 CLI：交互聊天、单次提问、列出/拉取模型。
 */

import { Command } from "commander";
import { Ollama } from "ollama";
import * as readline from "readline";

const VERSION = "1.0.0";
/** 未指定 -m 时使用的默认模型名（须已在本机 ollama 中存在） */
const DEFAULT_MODEL = "qwen3:4b";
/** Ollama HTTP API 地址，默认本机默认端口 */
const DEFAULT_HOST = "http://localhost:11434";

const program = new Command();

program
  .name("ai")
  .description("CLI tool for chatting with local Ollama LLM")
  .version(VERSION);

// --- 子命令：交互式多轮对话 ---
program
  .command("chat")
  .description("Start an interactive chat session")
  .option("-m, --model <model>", "Model to use", DEFAULT_MODEL)
  .option("--host <host>", "Ollama API host", DEFAULT_HOST)
  .option("-s, --system <prompt>", "System prompt")
  .action(async (options) => {
    await chat(options.model, options.host, options.system);
  });

// --- 子命令：单次问答（非交互） ---
program
  .command("ask <question>")
  .description("Ask a single question")
  .option("-m, --model <model>", "Model to use", DEFAULT_MODEL)
  .option("--host <host>", "Ollama API host", DEFAULT_HOST)
  .option("-s, --system <prompt>", "System prompt")
  .action(async (question, options) => {
    await ask(question, options.model, options.host, options.system);
  });

// --- 子命令：列出已安装模型 ---
program
  .command("models")
  .description("List available models")
  .option("--host <host>", "Ollama API host", DEFAULT_HOST)
  .action(async (options) => {
    await listModels(options.host);
  });

// --- 子命令：从注册表拉取模型到本机 ---
program
  .command("pull <model>")
  .description("Pull a model from registry")
  .option("--host <host>", "Ollama API host", DEFAULT_HOST)
  .action(async (model, options) => {
    await pullModel(model, options.host);
  });

/** 创建 Ollama 客户端；用 list() 探测服务是否可达 */
async function createClient(host: string) {
  const client = new Ollama({ host });
  try {
    await client.list();
    return client;
  } catch {
    console.error(`Cannot connect to Ollama at ${host}`);
    console.error("Make sure Ollama is running: ollama serve");
    process.exit(1);
  }
}

/** 交互式聊天：维护 messages 历史，支持 /exit、/clear 等内置指令 */
async function chat(model: string, host: string, systemPrompt?: string) {
  const client = await createClient(host);
  const messages: Array<{ role: string; content: string }> = [];

  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt });
  }

  console.log(`\n  Chatting with ${model} (type /help for commands, /exit to quit)\n`);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const prompt = () => {
    rl.question(" You: ", async (input) => {
      const trimmed = input.trim();

      if (!trimmed) {
        prompt();
        return;
      }

      if (trimmed === "/exit" || trimmed === "/quit") {
        console.log("\n  Goodbye!\n");
        rl.close();
        return;
      }

      if (trimmed === "/help") {
        console.log("\n  /exit  - Exit chat");
        console.log("  /clear - Clear conversation history");
        console.log("  /model - Show current model");
        console.log("  /help  - Show this help\n");
        prompt();
        return;
      }

      if (trimmed === "/clear") {
        messages.length = 0;
        if (systemPrompt) {
          messages.push({ role: "system", content: systemPrompt });
        }
        console.log("  Conversation cleared.\n");
        prompt();
        return;
      }

      if (trimmed === "/model") {
        console.log(`  Current model: ${model}\n`);
        prompt();
        return;
      }

      messages.push({ role: "user", content: trimmed });

      try {
        process.stdout.write(" AI: ");
        let fullResponse = "";

        const stream = await client.chat({
          model,
          messages: messages as any,
          stream: true,
        });

        for await (const chunk of stream) {
          process.stdout.write(chunk.message.content);
          fullResponse += chunk.message.content;
        }

        console.log("\n");
        messages.push({ role: "assistant", content: fullResponse });
      } catch (err: any) {
        console.error(`\n  Error: ${err.message}`);
        if (err.message?.includes("not found")) {
          console.error(`  Try pulling it first: ai pull ${model}`);
        }
      }

      prompt();
    });
  };

  prompt();
}

/** 单次提问：流式输出回复，失败则退出码 1 */
async function ask(question: string, model: string, host: string, systemPrompt?: string) {
  const client = await createClient(host);
  const messages: Array<{ role: string; content: string }> = [];

  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt });
  }

  messages.push({ role: "user", content: question });

  try {
    const stream = await client.chat({
      model,
      messages: messages as any,
      stream: true,
    });

    for await (const chunk of stream) {
      process.stdout.write(chunk.message.content);
    }
    console.log();
  } catch (err: any) {
    console.error(`Error: ${err.message}`);
    if (err.message?.includes("not found")) {
      console.error(`Try pulling it first: ai pull ${model}`);
    }
    process.exit(1);
  }
}

/** 打印本机已安装的模型及大致体积 */
async function listModels(host: string) {
  const client = await createClient(host);

  try {
    const response = await client.list();

    if (!response.models || response.models.length === 0) {
      console.log("No models installed. Pull one with: ai pull <model>");
      return;
    }

    console.log("\n  Available models:\n");
    for (const model of response.models) {
      const size = (model.size / 1024 / 1024 / 1024).toFixed(1);
      console.log(`    ${model.name.padEnd(30)} ${size} GB`);
    }
    console.log();
  } catch (err: any) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

/** 从 Ollama 注册表拉取模型，控制台显示进度状态 */
async function pullModel(model: string, host: string) {
  const client = await createClient(host);

  console.log(`Pulling ${model}...`);

  try {
    const stream = await client.pull({ model, stream: true });

    for await (const chunk of stream) {
      if (chunk.status) {
        const status = chunk.status === "success"
          ? " Done!"
          : ` ${chunk.status}`;
        readline.cursorTo(process.stdout, 0);
        process.stdout.write(`  ${status}`);
      }
    }
    console.log(`\n  ${model} pulled successfully.`);
  } catch (err: any) {
    console.error(`\nError: ${err.message}`);
    process.exit(1);
  }
}

// 无子命令时（例如 pnpm start → node bin/ai.js）默认进入交互聊天
if (process.argv.slice(2).length === 0) {
  process.argv.push("chat");
}

program.parse();
