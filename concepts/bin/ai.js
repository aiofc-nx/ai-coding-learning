#!/usr/bin/env node
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/chat.ts
var import_commander = require("commander");
var import_ollama = require("ollama");
var readline = __toESM(require("readline"));
var VERSION = "1.0.0";
var DEFAULT_MODEL = "qwen3:4b";
var DEFAULT_HOST = "http://localhost:11434";
var program = new import_commander.Command();
program.name("ai").description("CLI tool for chatting with local Ollama LLM").version(VERSION);
program.command("chat").description("Start an interactive chat session").option("-m, --model <model>", "Model to use", DEFAULT_MODEL).option("--host <host>", "Ollama API host", DEFAULT_HOST).option("-s, --system <prompt>", "System prompt").action(async (options) => {
  await chat(options.model, options.host, options.system);
});
program.command("ask <question>").description("Ask a single question").option("-m, --model <model>", "Model to use", DEFAULT_MODEL).option("--host <host>", "Ollama API host", DEFAULT_HOST).option("-s, --system <prompt>", "System prompt").action(async (question, options) => {
  await ask(question, options.model, options.host, options.system);
});
program.command("models").description("List available models").option("--host <host>", "Ollama API host", DEFAULT_HOST).action(async (options) => {
  await listModels(options.host);
});
program.command("pull <model>").description("Pull a model from registry").option("--host <host>", "Ollama API host", DEFAULT_HOST).action(async (model, options) => {
  await pullModel(model, options.host);
});
async function createClient(host) {
  const client = new import_ollama.Ollama({ host });
  try {
    await client.list();
    return client;
  } catch {
    console.error(`Cannot connect to Ollama at ${host}`);
    console.error("Make sure Ollama is running: ollama serve");
    process.exit(1);
  }
}
async function chat(model, host, systemPrompt) {
  const client = await createClient(host);
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt });
  }
  console.log(`
  Chatting with ${model} (type /help for commands, /exit to quit)
`);
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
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
        console.log(`  Current model: ${model}
`);
        prompt();
        return;
      }
      messages.push({ role: "user", content: trimmed });
      try {
        process.stdout.write(" AI: ");
        let fullResponse = "";
        const stream = await client.chat({
          model,
          messages,
          stream: true
        });
        for await (const chunk of stream) {
          process.stdout.write(chunk.message.content);
          fullResponse += chunk.message.content;
        }
        console.log("\n");
        messages.push({ role: "assistant", content: fullResponse });
      } catch (err) {
        console.error(`
  Error: ${err.message}`);
        if (err.message?.includes("not found")) {
          console.error(`  Try pulling it first: ai pull ${model}`);
        }
      }
      prompt();
    });
  };
  prompt();
}
async function ask(question, model, host, systemPrompt) {
  const client = await createClient(host);
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt });
  }
  messages.push({ role: "user", content: question });
  try {
    const stream = await client.chat({
      model,
      messages,
      stream: true
    });
    for await (const chunk of stream) {
      process.stdout.write(chunk.message.content);
    }
    console.log();
  } catch (err) {
    console.error(`Error: ${err.message}`);
    if (err.message?.includes("not found")) {
      console.error(`Try pulling it first: ai pull ${model}`);
    }
    process.exit(1);
  }
}
async function listModels(host) {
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
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
async function pullModel(model, host) {
  const client = await createClient(host);
  console.log(`Pulling ${model}...`);
  try {
    const stream = await client.pull({ model, stream: true });
    for await (const chunk of stream) {
      if (chunk.status) {
        const status = chunk.status === "success" ? " Done!" : ` ${chunk.status}`;
        readline.cursorTo(process.stdout, 0);
        process.stdout.write(`  ${status}`);
      }
    }
    console.log(`
  ${model} pulled successfully.`);
  } catch (err) {
    console.error(`
Error: ${err.message}`);
    process.exit(1);
  }
}
if (process.argv.slice(2).length === 0) {
  process.argv.push("chat");
}
program.parse();
