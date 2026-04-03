# 使用方法

- **`"stream": false`**：一次返回整段 JSON，不做 SSE 流式。
- **`"think": false`**（顶层字段）：按 Ollama 文档关闭单独的思考通道；若 `qwen3:4b` 仍把长推理写在正文里，一般会包在 `</think>` 之后，下面脚本会去掉这一段，只打印最终回答。

**推荐：终端里只打印最终回答（非流式 + 去掉正文里的思考块）**

```bash
curl -s http://localhost:11434/api/chat -d '{
  "model": "qwen3:4b",
  "messages": [{ "role": "user", "content": "Hello!" }],
  "stream": false,
  "think": false
}' | python3 -c "
import sys, json, re
c = json.load(sys.stdin).get('message', {}).get('content', '') or ''
c = re.sub(r'(?s).*?</think>\s*', '', c)
print(c.strip())
"
```

**仅依赖 `jq`**（适合 `content` 里已没有思考前缀时）：

```bash
curl -s http://localhost:11434/api/chat -d '{
  "model": "qwen3:4b",
  "messages": [{ "role": "user", "content": "Hello!" }],
  "stream": false,
  "think": false
}' | jq -r '.message.content'
```

**原始整段 JSON（调试用）**：

```bash
curl -s http://localhost:11434/api/chat -d '{
  "model": "qwen3:4b",
  "messages": [{ "role": "user", "content": "Hello!" }],
  "stream": false,
  "think": false
}'
```
