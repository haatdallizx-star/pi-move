# 给自己的聊天后端接上 Pi

**Pi Move · 纯文本接入教程**

假设你已经有一个聊天应用。前端画气泡，数据库存聊天记录，后端有个函数负责问模型。你想这周用订阅，下周换成按量付费的 API，原窗口、人格和记忆都继续用。先找出最后那个函数。

这份教程从这里开始。已经能读出历史的后端，**不用先导出全部聊天记录**。第一次只拿虚构对话测试。

## 1　分清三个问题

| 你关心的事 | 在哪里决定 |
| --- | --- |
| 我想跟哪个模型说话？ | 渠道能提供的模型目录，以及账号实际拥有的权限。 |
| 这轮用订阅还是扣 API 余额？ | 选择的登录方式、套餐或密钥和服务商计费规则。 |
| 它能看到哪些往事？ | 你后端给这轮准备的人格、接续点、最近原文和新消息。 |

Pi 有一个能在终端里直接使用的编程助手，也有供程序调用的组件。这里用其中的 **pi-ai** 把几家的调用方式统一起来。模板还提供一条独立的本机 Claude Code 路径。两条路径都能从后端用同一个函数调用。

**例子**　用户昨天先提议画灯塔，后来改口画旧邮筒。今天问「那后来决定画什么？」如果后端只传了今天这一句话，换哪家模型都没有昨天的依据。要接上昨天，后端可以带上原对话，或在接续点写明谁改了主意、为什么、最后定了什么。

## 2　先在本地演练

解压 Pi Move，在包含 `package.json` 的目录打开终端。运行环境为 Node.js 24 或更高版本。每条命令单独执行。

```sh
node cli.js demo
npm ci --ignore-scripts
npm test
node examples/backend-demo.js
```

第一条离线演示摘要失败和回退。第二条下载固定版本依赖。最后两条用模拟回复检查接口。这个阶段不用填密钥，也不消耗模型额度。

若已有自己的后端，先把解压的目录放在后端项目旁边。下文假设你在解压目录中演练。准备一份 `.env`，已有文件则直接编辑。

```sh
cp .env.example .env
```

Windows PowerShell 可用 `Copy-Item .env.example .env`。示例默认只跑本地虚构对话。

## 3　从下表选一条路

| 你已有的资源 | PI_PROVIDER | 在运行后端的机器上准备 |
| --- | --- | --- |
| ChatGPT 的 Codex 使用权 | openai-codex | 运行 `npm run pi -- login openai-codex` |
| ChatGPT 支持的 OpenAI 登录路线 | chatgpt | 运行 `npm run pi -- login chatgpt`，可用模型与上面不同 |
| 个人 Claude Code 套餐登录 | claude-local | 安装并登录官方 CC，用 `claude auth status` 核对 authMethod 为 claude.ai |
| GitHub Copilot | github-copilot | 运行 `npm run pi -- login github-copilot` |
| Kimi Code 账号 | kimi-login | 运行 `npm run pi -- login kimi-login` |
| Kimi Code 套餐 Key | kimi-coding | 填 KIMI_API_KEY |
| GLM 或 Qwen 的对应套餐 Key | zai 或 qwen-token-plan | 分别填 ZAI_API_KEY 或 QWEN_TOKEN_PLAN_API_KEY，核对地区及套餐对应的入口 |
| Anthropic、OpenAI 或 OpenRouter API | anthropic、openai 或 openrouter | 分别填 ANTHROPIC_API_KEY、OPENAI_API_KEY 或 OPENROUTER_API_KEY |
| 官方或兼容中转 API | custom | 填 API_BASE_URL、API_KEY、API_FORMAT、PI_MODEL；见 [完整教程](pi-move-full.md) 第 03 章 |

这张表列出模板实现的入口。账号可见的模型、地区、产品使用范围和额度由上游决定。套餐 Key 也长得像 API Key，先在服务商后台核对它属于哪一份账单。**模板不会在订阅不可用时自动换成你另填的按量 Key。**

### 路线 A　通过 Pi 登录自己的 ChatGPT 账号

```sh
npm run pi -- login openai-codex
npm run pi -- account openai-codex
npm run pi -- models openai-codex
```

按终端指引完成授权。第一条连接账号，第二条只检查本地登记情况，第三条打印 SDK 目录。把以下两项写到 `.env`，第二项替换为你能用的完整模型 ID。

```dotenv
PI_PROVIDER=openai-codex
PI_MODEL=替换为你的模型ID
```

以后要退出这个模板的本机登录，可以运行 `npm run pi -- logout openai-codex`。登录跟着执行环境走。在笔记本登录，远程服务器不会自动获得权限。集成后要让登录进程和后端使用同一私有账号目录，建议将 PI_AUTH_DIR 设为同一个绝对路径。

### 路线 B　已有个人 Claude Code

在**运行后端的同一个系统用户**下确认 `claude auth status`。使用支持 authMethod 和文中参数的近期官方版本。选择本机入口时可以用以下配置。

```dotenv
PI_PROVIDER=claude-local
PI_MODEL=sonnet
```

模板启动本机的 `claude -p`。它读取标准输入，输出一次 JSON 回答。每轮都把接续点与原文整理成单次文本发过去。CC 仍有自己的运行逻辑，最终请求和 Pi 直连 API 不完全相同。这里用纯文本配置，关闭内置工具、技能和 MCP 工具调用，使用临时工作目录，不续用 CC 的旧聊天。若提供人格文件，它会替换此次运行的默认系统提示。CC 仍可能加载用户级配置，先检查自己的 hooks。

**几种常见说法**

- `-p` 是调用 Claude Code 的非交互方式。普通套餐登录和带 `--bare` 的调用有区别，后者不采用套餐登录。
- tmux 负责保持终端进程。关掉连接后进程还可以继续跑。它既不提供模型，也不改变账单。
- Claude Agent SDK 让代码控制代理运行、工具和会话。Anthropic API SDK 则是直接向模型接口发请求。两种 SDK 的用途不同。
- 反向代理通常接收网络请求再转给上游。模板的本机路径启动子进程，未架设对外转发服务。

按 Anthropic 的个人使用说明，自己用套餐登录运行 `claude -p` 或 Agent SDK 可以走套餐额度。面向其他人的产品应另用官方支持的 API 或授权方案。开源模板让使用者自行在自己机器上配置，未提供共享 Claude 账号或代登录入口。

### 路线 C　直接使用 API

例如使用 Anthropic API，在终端执行 `npm run pi -- models anthropic`。将 `.env` 中的渠道改为 `anthropic`，填 `PI_MODEL` 和 `ANTHROPIC_API_KEY`。用 OpenAI 或 OpenRouter 时按表换三项即可。真实密钥只留在自己的服务器上。

## 4　接到旧后端

### 已经有自己的数据库、摘要或记忆检索

只接 `generate`。它接收你准备好的消息，返回文字、用量和渠道标识，不写入聊天档案，也不会自行切走历史。下面的示例使用 ES 模块，保存为模板根目录的 `try.mjs`。**从这里开始会实际调用选中的模型。**

```js
import { createBackend } from './backend.js'

const ai = createBackend()
const answer = await ai.generate({
  checkpoint: '用户原先想画灯塔，得知已拆后改画旧邮筒。',
  messages: [
    { role: 'user', content: '右下角留给邮票。' },
    { role: 'assistant', content: '好，我还欠你一句寄语。' },
    { role: 'user', content: '后来决定画什么？你还答应了我什么？' }
  ]
})
console.log(answer.text)
console.log(answer.route, answer.usage)
```

```sh
node --env-file=.env try.mjs
```

核对回复是否提到旧邮筒和寄语，再到所选渠道核对账单。嵌到原项目时只需把导入路径改成实际相对路径，比如 `./pi-move/backend.js`，并由原后端在启动时加载环境变量。可以传 `system` 字符串作为人格。最后一条 user 放本轮问题，别重复追加。模型及账号配置留给后端，避免由聊天内容直接决定费用或凭据。

### 想把摘要和接续点也交给模板

用 `advance`。首次调用可省略 state。后续把同一窗口上次返回的 state 原样传回。已有消息的窗口可用 `readSource(JSON.stringify({ messages })).state` 初始化一次。这里的 messages 只放已完成的旧对话。

```js
const first = await ai.advance({ question: '给未来的我寄一封信吧。' })
const next = await ai.advance({ state: first.state, question: '你想写什么？' })
console.log(next.text)
```

真实接入时，按用户和会话读取状态，成功后把返回的 state 与本轮消息一起保存，写入前核对会话版本。它包含全量原文和摘要历史。不要把这个对象当作聊天气泡返回前端。

自动摘要默认关闭。启用后只看同一会话版本上一次有效的实报输入量。可另配 PI_SUMMARY_PROVIDER 和 PI_SUMMARY_MODEL，让摘要走另一个账号或 API。这样旧对话材料会发给所选摘要渠道。详见 [命令与配置手册](reference.md)。

### 后端用 Python 或其他语言

运行 `python3 examples/call.py` 可离线演练。接入时调用其中的 `ask(messages)`，默认使用真实配置。其他语言也能通过子进程调用 `node --env-file=.env bridge.js`。在模板根目录启动，标准输入写一份和 generate 相同的 JSON，关闭输入，从标准输出读取一份 JSON。改用 `--advance` 时遵循 advance 的输入格式。这个方式每轮启动一个进程，适合个人文字聊天。

## 5　上线前，用一个测试窗口验收

- **带得过去**　旧邮筒是最终决定，灯塔是被放弃的方案，寄语是助手的承诺。核对这三点。
- **换得回来**　先备份原窗口。换渠道时只换配置，不清空原文。回原后端前把新消息同步回去。
- **算得明白**　有用量回执就记录，没有就显示未知。区分模型实际输入量、命中的缓存和最终费用。缺失订阅授权时检查是否明确失败。
- **没有悄悄缩水**　这版只提供完整文字回复。原应用若依赖流式气泡、工具、图片、语音或原生线程续接，先保留原入口，单独验证这些功能再迁移。

## 可以直接交给编程助手的任务

> 阅读 Pi Move 的 backend.js、README 和我的后端。定位现有发消息函数，先用虚构数据离线演练。已有历史和摘要管理时只接 generate，需要模板管理接续点时接 advance。保留原人格、数据库、旧渠道和回退开关。列出工具、流式和附件的差异。用一个测试窗口验证新问题只出现一次、会话不串、授权失效不换付费渠道。配置由我在自己的机器上填写，报告只列渠道及验收结果。不要发布项目或上传私人材料。

## 核对依据

- [Pi 账号与套餐表](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/subscriptions.md) 和 [Pi 的 Anthropic 接入源码](https://github.com/earendil-works/pi/blob/main/packages/ai/src/providers/anthropic.ts)。表格和底层代码列出的能力可能有差异。
- [Claude 套餐对 Agent SDK 与命令行的说明](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)、[Claude Code 非交互模式](https://code.claude.com/docs/en/headless) 和 [命令行参数](https://code.claude.com/docs/en/cli-reference)。
- [Anthropic 对第三方应用登录与计费的说明](https://support.claude.com/en/articles/13189465-log-in-to-your-claude-account) 和 [Agent SDK 接入说明](https://code.claude.com/docs/en/agent-sdk/overview)。
- [tmux 会话说明](https://github.com/tmux/tmux/wiki/Getting-Started) 和 [反向代理的含义](https://www.cloudflare.com/learning/cdn/glossary/reverse-proxy/)。
