# 把 Pi Move 放进自己的后端

在开发库里先选一个测试窗口，把原应用的可见文本快照交给接入层。原数据库继续留作原件。完成回退演练后，再决定是否切换该窗口的生成入口。

## 直接套用

先在模板目录执行 `npm ci --ignore-scripts`。Node.js 的服务端可从 `./pi-move/backend.js` 导入 createBackend，也可在宿主项目使用 `npm install ./pi-move` 后从 `pi-move` 导入。Python 调用见 `examples/call.py`。支持的订阅入口、账单和快速验收见 [接入教程](quickstart.md)。在宿主进程加载环境变量，跨工作目录时为 PI_AUTH_DIR 和 PI_PERSONA_FILE 设置绝对路径。

| 方法 | 输入 | 输出 |
| --- | --- | --- |
| ai.generate | messages 含本轮，system 与 checkpoint 可选 | text、usage、route |
| ai.advance | question、可选的 state 与 system | text、usage、route、新 state 与摘要 receipts |
| ai.compact | 已保存的 state | 新 state 与 receipts |

只传纯文本，响应为完整文字。Python 及其他语言调用 bridge.js 时，每次只发一个请求。退出码为 0 时读标准输出，失败从标准错误读 JSON。生产接入自行决定如何展示错误、何时重试。不同用户应使用独立后端配置和私有授权目录。

## 模块边界

| 文件 | 输入与返回 |
| --- | --- |
| src/archive.js | readSource 接收 JSON 文本，返回带 state 的对象。contextFor 返回人格、当前接续点和未覆盖的历史。restore 只切换版本。 |
| src/continuity.js | reply 和 compact 使用注入的渠道，成功后返回新 state。传入状态保持不变。checkpointPrompt 是唯一的通用摘要指令。 |
| src/pi.js | channel 配置 Pi 的账号或密钥渠道，也可分派到本机 Claude Code，send 接收对话上下文，返回 text 和 usage。catalog 只读本地目录。 |
| src/store.js | session 管理本机文件。已经有数据库时可替换这一层。 |
| tests/pi.test.js | 用真实 SDK 加本地模拟 SSE 检验报文和读数，无需外部模型。 |

## 底层自定义示例

下面是一段放在项目根目录的服务端模块。调用 continueWindow 时会发送真实模型请求。历史里只放已保存的旧消息，question 传一次。

```js
import { channel } from './src/pi.js'
import { reply } from './src/continuity.js'

export async function continueWindow(state, question, persona, env) {
  const chat = channel({
    provider: env.PI_PROVIDER,
    modelId: env.PI_MODEL
  }, env)
  const options = {
    chat, summary: chat, persona,
    autoAt: 0, keepTurns: 8, segmentBytes: 48000
  }
  return reply(state, question, options)
}
```

- 应用层按当前用户与会话取得快照。首次导入可用 `readSource(JSON.stringify({ messages })).state`。后续继续读上次保存的 state，保留版本与用量关联。
- 后端已有待答用户消息时，先确认最后一条就是这次输入，再将 question 传为 undefined。reply 会把它移到本轮末尾，避免重复追加。
- 回复完整后再保存返回的 state。数据库实现可按会话版本条件更新，同时保存新消息和接续点。并发冲突时先核对已有回执，避免重复派发和覆盖新消息。
- 要换摘要模型，给 options.summary 传另一个 channel。自定义渠道实现 `{ id, send(request) }`，返回 `{ text, usage: { input, read, write, output } }`。input 是包含缓存读写的实报总输入。无法确认实报时返回 usage 为 null。
- 模板把接续点作为单独的历史资料块，按原来先后顺序保留双方发言。用户配置的人格占系统指令位置。临时检索结果或工具信息接入后要明确标识来源，避免把它们记成用户发言或缓存锚点。

## 缓存与路由

`PI_CACHE=explicit-12h` 是可选请求策略。Pi 序列化后逐项比对角色和文本，一致时标记固定系统提示与最多三条最近的历史用户消息。全部历史用户文本保持块格式。当前问题、接续点和助手回复不设标记。格式变化或已有标记冲突时保留原请求。TTL 是请求参数，命中看后续返回的 read，不能从标记推断实际保存时长或收费。

`PI_TIER=flex` 会加入 service_tier，OpenRouter 路由预设限定 openai/flex 并关闭其供应商回退。可用 PI_SUMMARY_CACHE 和 PI_SUMMARY_TIER 覆盖摘要的相应配置。模板没有做自动比价或设定各模型单价。目录可见、真实权限、路由可用和命中缓存需要分别确认。

## 迁移验收

| 场景 | 可观察结果 |
| --- | --- |
| 总条数和切点 | 全量导出保留每条原文。接续点覆盖 N 条时，preview 的历史从第 N+1 条开始。 |
| 改过主意 | 用虚构样例分别问最终画面、改动理由、谁还欠一句寄语。核对上一次回答中的新变化。 |
| 分段失败 | 第二段返回空正文时，旧接续点仍然生效，主模型没有收到该轮问题。 |
| 切换模型 | 后续发送沿用原始消息与接续点，之前模型的输入读数不再触发自动压缩。 |
| 回退 | restore 0 后仍能看见迁移后新聊的消息。切回原后端之前，先把这些新增消息同步回原应用。 |
| 意外断开 | 调用失败不会更新磁盘。若要接到在线产品，应在宿主侧处理断线、计费核对和请求去重。 |

`npm test` 只覆盖本地流程、Pi 请求组装与模拟响应。准备接真实账户时，用独立测试会话和虚构内容核对路由、计费和失败处理。
