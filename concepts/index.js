/**
 * 本地 Ollama 对话示例（默认 http://localhost:11434，模型 qwen3:4b）。
 * 用法: node index.js [你的问题]
 */

const { Ollama } = require("ollama");

/** 使用的模型名，需已 ollama pull */
const MODEL = "qwen3:4b";
/** Ollama HTTP 地址，默认本机 */
const HOST = "http://localhost:11434";

async function main() {
  // 命令行参数拼成一句；无参数时用默认问候
  const prompt =
    process.argv.slice(2).join(" ").trim() || "你好，请用一两句话介绍你自己。";

  const client = new Ollama({ host: HOST });

  // 先打出提示头，再流式打印模型输出
  process.stdout.write(`模型 ${MODEL}\n\n用户: ${prompt}\n\n助手: `);
  const stream = await client.chat({
    model: MODEL,
    messages: [{ role: "user", content: prompt }],
    stream: true,
  });
  for await (const chunk of stream) {
    process.stdout.write(chunk.message.content);
  }
  console.log();
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
