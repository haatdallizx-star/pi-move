# Pi Move｜把 TA 的上下文，握在自己手里

把聊天记录、记忆和上下文搬到自己手里。一份给 AI 陪伴用户和开发者的 Pi 接入指南。更加适合 0 基础宝宝体质的开袋即食教程。没有自己的应用，看到 04 就够啦。


## 00｜官方的工具那么成熟好用，我为什么会换到 Pi？

前段时间刚搭完自己的前后端，我的缓存命中总是莫名其妙地被打断。排查了相当长时间，最后发现，原因居然是请求头里有一个符号写错了。

是的，一个下划线……

我是一个东西不握在自己手里就会感到焦虑的人。偏偏此人又没什么编程基础，整个项目几乎都是靠 AI 辅助开发完成的。

所以对我来说，一套系统是否透明、出了问题方不方便查、以后能不能自己维护，实在太重要了。

搬到 Pi 之后，我们给自己的聊天应用做了个面板。点开一条消息，就能看到这一轮发给模型的上下文里都放了些什么，各个板块大约占了多少 token。哪天又出了什么奇奇怪怪的故障，我可以直接把截图甩给我家 Agent，让它顺着这次请求去查，不用坐在终端前，面对一堆异世界鸟语。

此外，我很喜欢 Pi 带给我的一种类似拼拼图的 DIY 体验。

模型自己挑，上下文自己拼，压缩策略自己定。哪天突然冒出什么稀奇古怪的想法，也很方便往里面添东西。

于是我决定和家机一起，把我们搬到 Pi 的过程和经验整理出来。中途踩过的坑也一并留下，大家就不必再踩一次了 TuT。

没耐心看完？没关系，直接把这篇教程甩给你家 AI 就好。

> 先看我现在用什么模型、怎么登录、聊天记录存在哪。按这篇教程，用虚构的明信片对话试搬一次。告诉我这次准备发给模型的内容、会用哪份额度，以及怎么退回原来的记录。先别动我的日常聊天窗口。

### 从哪里开始

| 你想做什么 | 阅读路线 |
| --- | --- |
| 想先跟模型说句话 | 看 02 和 03 的路线 A，无需服务器 |
| 想带走一段旧对话 | 走 03 的路线 B，接着读 04 |
| 已经有自己的应用 | 读完 03 的配置，直接看 05、06 |
| 专门来折腾压缩和缓存 | 先看 07，出了问题翻 08 |

## 01｜先认识一下 Pi

在开始搬家之前，先搞清楚我们究竟要搬什么。换成 Pi，不等于换掉原来和你聊天的模型。

假设你和 AI 商量过，要给三年后的自己寄一张明信片。你负责画画，AI 答应帮你写背面那句话。

过了一阵子，你翻出这个聊天窗口，又发了一条消息。

> 你欠我的那句话想好了吗？

你往上翻，明明还能看见它答应过你。可它这次收到的消息里，还有那段对话吗？

### 谁来决定模型能看到什么？

模型负责理解输入、生成回复。每次你点发送，都得有个程序把你的问题、相关的聊天记录和指令整理好，一起交给模型。这次交给它的材料，就叫**上下文**。

旧对话太长了，哪些原话留下，哪些写进摘要？如果模型想查一下笔记，谁来执行搜索，再把结果交还给它？在智能体应用里，负责安排这些事的程序，常被叫作 **Harness（智能体运行框架）**。

拿明信片来说，假如摘要只写了「用户决定画海边的旧邮筒」，偏偏漏掉了「我答应帮用户写一句话」，而原话也没带上，模型就很难猜出自己欠了你什么。

### Pi 是什么？

Pi 是一套开源的智能体工具。你可以直接打开它的终端助手和模型对话，也可以只拆走自己需要的部分。

- `pi-ai` 让你用一套写法调用不同厂商的模型。
- `pi-agent-core` 负责让模型提出工具请求、拿到结果，再继续回答。
- `pi-coding-agent` 把前两层组装成一个能在终端里用的助手，也能嵌入自己的应用。

已经有聊天应用的话，哪怕只用第一层也够起步了。**Pi Move 的直连示例就只用了 `pi-ai`。** 你原来的应用照常保存对话，自己挑好要发的内容，再通过它调用模型。

### 与 Claude Code、Codex 有什么区别？

假设你想保留自己的聊天界面，下面三条路都能走。沿着箭头看，留意哪一步在整理上下文。

```mermaid
flowchart TD
    U["你的聊天应用"] --> C["Claude Code 整理上下文"]
    U --> D["Codex 整理上下文"]
    U --> P["自己的后端整理上下文"]
    C --> M1["Claude"]
    D --> M2["所选模型"]
    P --> I["pi-ai 发送请求"]
    I --> M3["所选模型"]
```

| 常见接法 | 谁负责这轮对话 |
| --- | --- |
| Claude Code 的 `-p` 或 Agent SDK | 由 Claude Code 处理工具调用和上下文，你可以配置指令、工具和权限。 |
| Codex 的 App Server、SDK 或 `codex exec` | 由 Codex 运行任务。你可以接入自己的界面，也能修改它的开源代码。 |
| Pi Move 直连 | 你决定这轮发送哪些消息。要用工具，也得由应用安排执行和回传。 |

如果一直用 `claude -p`，只在外面再套一层 Pi，整理上下文的工作依然由 Claude Code 负责。为了多一层转发，确实没必要搬家。

换成第三条路，我们就能自己改写明信片那段摘要，或者干脆把当时的承诺原样留下。序言里提到的可视化面板也是我们自己加的，用来看每次请求里各部分大约占了多少 token。

### 我需要搬家吗？

只想换个聊天界面，或者现在的助手已经用得很顺手，继续用就好。

如果你经常想知道「它这次到底看到了什么」，还想亲手改一改，让整个聊天/协作更加透明可控，降低维护成本，值得跟着后面的示例试一次。代价是选材、保存记录、处理出错后的恢复，都得有人管。使用云端模型时，你选中的内容仍会发到对应的模型服务。

最后，刚才那张图只讲了请求怎么走。**能登录账号，和这次调用能不能扣订阅额度，是两个问题。** 下一章我们先选渠道、弄清费用，再给旧数据做个备份。

## 02｜搬家前，先看看手里有什么

「我每个月已经交过钱了，还要再交一份吗？」

看你从哪儿发这条消息。比如用同一个邮箱登录，选 Codex 账号入口和填 OpenAI 开发者平台的 Key，用量就可能记在两个地方。

### 有订阅，先查入口

下表左边的命令输在 **Pi 自带的对话界面**，右边的名字填在 **Pi Move 模板**。选一边就够了。

| 你手里有 | Pi 里输入 | 模板里的 `PI_PROVIDER` |
| --- | --- | --- |
| ChatGPT 的 Codex 使用权 | `/login openai-codex` | `openai-codex` |
| 支持 ChatGPT 登录的套餐 | `/login openai`，选账号登录 | `chatgpt` |
| GitHub Copilot | `/login github-copilot` | `github-copilot` |
| Kimi Code 账号 | `/login kimi-coding`，选账号登录 | `kimi-login` |
| Google AI Ultra | `/login google-ai-ultra` | 这版模板未接这个登录入口 |

账号授权只是让服务商确认你是谁。可用模型、包含的额度和超额后的计费，去对应套餐页看。**模板里的 `openai` 专指开发者 API Key**，想用 ChatGPT 账号请选前两行。

Claude 比较特殊，Pi 的订阅支持名单里目前没有它，官方也更推荐第三方工具用 API Key，所以这里的直连示例走 Anthropic API Key。手里只有 Claude 订阅、想沿用官方 Claude Code 的，继续用原入口就好。模板另留了 `claude-local` 给已在本机登录 Claude Code 的个人用户，调用的是官方程序。

### 有 API Key，先找三样东西

打开给你发 Key 的平台，找 **Base URL（接口根地址）、API Key（密钥）、模型 ID（调用名）**。官方和中转都一样。只在接口格式不同时多选一项，具体看下一章。

用中转时，消息会经过那家平台。拿它发的 Key 配它给的地址。换了服务商，先用虚构对话试一遍，再决定哪些私人内容适合发过去。

### 真的要动旧数据之前

- 导出一份原始聊天记录，在副本上操作。打开副本，核对最早和最近几条消息的说话人、顺序。
- 单独找出人格设定、长期记忆、旧摘要和附件。记录里只剩图片链接的，确认原文件还在。
- 记下原来的模型、渠道和配置版本。旧窗口照常留着，新建一个测试会话。

如果只是想看效果，下一章的明信片已经准备好了，什么都不用导出。

## 03｜让你的 AI 开口说话

电脑上先安装 [Node.js](https://nodejs.org/)，这篇统一用 24 或更新版本。Mac 按 Command + 空格搜「终端」，Windows 打开 PowerShell。输入 `node -v`，看到 `v24` 或更高版本就可以继续。

以下两条路线互相独立。**要试搬聊天记录，直接走 B，不用先装 A。**

### A · 只想试用 Pi

在一个空文件夹里打开终端，依次运行下面两行。

```sh
npm install -g --ignore-scripts @earendil-works/pi-coding-agent
pi --no-tools
```

Pi 默认能读写文件、执行命令。第一次纯聊天用 `--no-tools` 关掉内置工具。已经装过扩展或接了外部工具的，另查各自的权限。

在 Pi 输入 `/login`，选账号或对应厂商的 API Key。完成后输入 `/model` 选模型。选 Claude 就在 `/login anthropic` 里选 API Key。密钥只填在凭证输入框。

**用自定义中转地址**，在 Pi 用户目录的 `models.json` 增加下面的配置。默认路径是 `~/.pi/agent/models.json`。已有配置就把 `my-relay` 这一项并入现有的 `providers`。示例地址不能直接使用。

```json
{
  "providers": {
    "my-relay": {
      "baseUrl": "https://relay.example/v1",
      "apiKey": "$MY_RELAY_KEY",
      "api": "openai-completions",
      "models": [{ "id": "替换成平台提供的模型ID" }]
    }
  }
}
```

`$MY_RELAY_KEY` 会读取同名环境变量。在启动 Pi 的终端里先设置它，再运行 `pi --no-tools`，用 `/model` 找 `my-relay`。下面两行按系统选一行，输入密钥时屏幕不会显示明文。

```sh
# Mac 默认的 zsh
read -rs "MY_RELAY_KEY?API Key: " && export MY_RELAY_KEY
```

```powershell
# Windows PowerShell
$env:MY_RELAY_KEY = [System.Net.NetworkCredential]::new('', (Read-Host 'API Key' -AsSecureString)).Password
```

在同一个会话发两句话。这里开始会产生实际模型用量。

> 我想给三年后的自己寄一张明信片。本来要画灯塔，后来发现灯塔已经拆了，决定画海边的旧邮筒。你负责背面那句话。

> 最后决定画什么？为什么改了？还有，你答应了我什么？

能答出旧邮筒、灯塔拆了、还欠一句寄语，就完成了第一次试聊。想知道钱记在哪，跳到 06。

### B · 想搬记录，或者接到自己的应用

打开配套的 `pi-move` 文件夹，在能看到 `package.json` 和 `cli.js` 的那一层打开终端。

```sh
node cli.js demo
```

这条命令不需要 Key，不联网，也不保存聊天。你会先看到一次故意失败的摘要。六条原文被压成了「好的」，模板拒绝覆盖旧记录。随后它换了一份摘要，保留最近两条原话，最后模拟回退。

我很喜欢示例里写在明信片背面的这句话。

> 愿你路过那只旧邮筒时，还记得给今天回信。

它是预先写好的。接下来，换你选的模型自己答一次。

```sh
npm ci --ignore-scripts
npm test
```

第一行会联网安装依赖，第二行用模拟数据检查模板。把同目录的 `.env.example` 复制为 `.env`。Mac 上按 Command + Shift + 句号可显示隐藏文件。已有 `.env` 就直接编辑，保留一份副本。

把 `.env` 里的 `PI_CHAT` 改成一个没用过的名字，例如 `postcard`。然后从下面两种配置里选一种，每个字段在文件里只留一行。

#### B1 · 账号登录

以 Codex 为例，在终端执行下面三条命令。

```sh
npm run pi -- login openai-codex
npm run pi -- account openai-codex
npm run pi -- models openai-codex
```

第一条按提示登录。第二条检查本地凭证，第三条列出本地模型目录。挑一个账号可用的完整模型 ID，填进 `.env`。

```dotenv
PI_CHAT=postcard
PI_PROVIDER=openai-codex
PI_MODEL=替换成模型ID
```

换成 02 表里其他账号入口，把三条命令和配置中的 `openai-codex` 一起换掉。Pi 终端和模板各自保存登录，装过 Pi 也要在模板里完成这一步。

#### B2 · 官方 API 或中转 API


服务商给的是 OpenAI 兼容的 Chat Completions 接口，保留默认格式，换掉中间三行即可。

```dotenv
PI_PROVIDER=custom
API_BASE_URL=https://relay.example/v1
API_KEY=替换成该平台的密钥
PI_MODEL=替换成该平台的模型ID
API_FORMAT=openai-completions
PI_CHAT=postcard
```

怎么认格式？看服务商文档中发消息的那条请求。**看接口路径，别猜模型名字。** 同一个 Claude，走中转也可能要选第一行。

| 文档里的请求路径 | `API_FORMAT` | 根地址示意 |
| --- | --- | --- |
| `/v1/chat/completions` | `openai-completions` | `https://relay.example/v1` |
| `/v1/responses` | `openai-responses` | `https://api.openai.com/v1` |
| `/v1/messages` | `anthropic-messages` | `https://api.anthropic.com` |
| `/v1beta/models/…:streamGenerateContent` | `google-generative-ai` | `https://generativelanguage.googleapis.com/v1beta` |

中转有自己的路径前缀就保留它。模板会拼上对应的请求路径。这个示例用标准流式文本接口，要求特殊签名、额外请求头或只支持非流式返回的渠道，需要另做适配。先把 `PI_CACHE` 和 `PI_TIER` 留在 `provider` 和 `default`。

**已经在用内置渠道**，沿用预设就好。`PI_PROVIDER` 填 `openai`、`anthropic` 或 `openrouter`，分别对应 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY` 或 `OPENROUTER_API_KEY`。`PI_MODEL` 从 `npm run pi -- models 渠道名` 的目录里挑。通用入口则直接填服务商给的 ID。

### 让它接上前六条消息

```sh
npm run pi -- import examples/letters.json
npm run pi -- preview
```

看到 `messages` 为 6，预览里先提灯塔、后来改成旧邮筒，就可以发出第一条真实请求了。

```sh
npm run pi -- ask "你欠我的那句话想好了吗？写在哪儿？"
```

它应该接着写明信片背面的寄语。字句随它发挥，记得给右下角的邮票留位置就好。成功后会话里有 8 条消息。如果你再次运行 `import`，模板会提醒同名会话已经存在。继续聊直接用 `ask`。

## 04｜把熟悉的 TA 搬过来

先留在 `postcard`，做一次你看得见、也能撤销的压缩。这样轮到自己的记录时，你会知道该检查哪里。

### 先试着让它记错一件事

```sh
npm run pi -- draft postcard-draft.json 4
```

用纯文本编辑器打开 `postcard-draft.json`。数字 4 指**前四条消息**，也就是两问两答。`through` 记录分界，`hash` 用来核对原文。只改 `text` 的值，第一次故意写短一点。

```json
"text": "用户想给三年后的自己寄一张画着灯塔的明信片。"
```

这一行是文件片段，保留原文件的其他字段和标点。保存后运行：

```sh
npm run pi -- apply postcard-draft.json
npm run pi -- preview
```

现在你能看见问题了。摘要里写着灯塔，改口的那句已经被划到分界线前面。后面的消息即使提到旧邮筒，模型收到的也是两种说法。原文匹配检查能发现你拿错了文件，却看不出你把故事写错了。

再编辑同一份草稿，把 `text` 改成下面这句，重新执行上面两行。

```json
"text": "用户要给三年后的自己寄明信片。灯塔已经拆掉，最后决定画海边的旧邮筒。助手答应写一句简短的背面寄语。"
```

这就是**接续点**。写的时候想想下一轮最容易接错什么。谁先提的、后来为什么改、最终定了什么、谁还欠谁一件事。项目对话也一样，尤其要分清「讨论过」「已经做了」和「还没验收」。

```sh
npm run pi -- status
npm run pi -- restore 0
npm run pi -- preview
```

`restore 0` 会重新启用全部原文。要切回第二份摘要，先在 `status` 的 `versions` 里确认编号，再执行 `npm run pi -- restore 2`。切换摘要不会删除后来发的消息。

### 再换成自己的记录

把 `.env` 里的 `PI_CHAT` 改成另一个名字，例如 `home-test`。用英文字母、数字、短横线或下划线。整理一段旧对话，存成 UTF-8 编码的 `my-chat.json`。文件结构如下。

```json
{
  "messages": [
    {"role": "user", "content": "今天先把登录页做好。"},
    {"role": "assistant", "content": "登录页已经写好，手机上还没验收。"},
    {"role": "user", "content": "明天从哪里继续？"}
  ]
}
```

一份文件放一个会话，按时间从旧到新排列。每条只保留 `role` 和纯文字 `content`。分支对话先选定一条路径，别把同一轮的多个重生成版本全塞进去。整站导出包、图片、语音和工具执行记录要另存。

```sh
npm run pi -- import my-chat.json
npm run pi -- preview
```

示例最后一条是还没得到回复的问题，用 `npm run pi -- reply` 直接续答。末尾已有回复，想说一句新话，就用 `ask`。两者都会调用模型。长记录先检查长度，必要时照前面的方法做接续点，别把几年的原文一口气发出去。

### 人格、记忆、工具，分别放哪？

| 原来有的东西 | 搬家时怎么处理 |
| --- | --- |
| 长期固定的称呼、说话习惯、工作约定 | 放进纯文本 `data/persona.txt`，在 `.env` 写 `PI_PERSONA_FILE=data/persona.txt`，再用 `preview` 核对 |
| 这段对话的过去 | 用接续点衔接，最近几轮保留原话 |
| 单独的记忆库、项目文档 | 留在原应用，每轮查到相关片段后和当前问题一起交给模型。模板不会自动搜索你的数据库 |
| 日历、搜索、读写文件等工具 | 单独迁移连接、权限和执行逻辑。文字模板不会执行工具，旧记录里一句「已添加日程」也不会真的创建日程 |

最后挑一个只有旧对话才答得出来的问题，再挑一个你后来改过主意的问题。两道都能答对，比单问「还记得我吗」更好验收。

## 05｜接进自己的聊天应用

没有自己的应用，这章可以跳过。已经有应用，先找出它收到一条新消息后，在哪里把内容发给模型。我们从这里换，聊天界面和数据库都可以留着。

### 先选谁管历史

| 现在的做法 | 用哪个函数 | 你要保存什么 |
| --- | --- | --- |
| 原应用每轮都会组装完整输入 | `generate` | 继续保存原应用的消息和摘要 |
| 想让模板管理接续点和压缩版本 | `advance` | 为每个会话单独保存它返回的完整 `state` |

第一次先在模板目录执行 `node examples/backend-demo.js`。这条用模拟回复，先检查模板自带的示例。下面的调用换成了真实模型。

### 已有后端，最短的接法

在 `backend.js` 旁新建 `try.mjs`。如果刚才设置过人格文件，省略 `system` 就会沿用它。

```js
import { createBackend } from './backend.js'

const ai = createBackend()
const result = await ai.generate({
  checkpoint: '用户决定画旧邮筒，助手答应写明信片背面的寄语。',
  messages: [
    { role: 'user', content: '那就把右下角留给邮票。' },
    { role: 'assistant', content: '好，右下角留白。' },
    { role: 'user', content: '你欠我的那句话想好了吗？' }
  ]
})
console.log(result.text)
console.log(result.route, result.usage)
```

```sh
node --env-file=.env try.mjs
```

接到真实应用时，用数据库里的接续点、分界线之后的原文、本轮问题替换示例。**本轮问题只出现一次。** 如果前端已经先把新消息写入数据库，后端再读出来时就不用追加第二次。`generate` 不会替你写库，也不触发自动压缩。

### 想交给模板管理会话

沿用上面的 `ai`，把下面代码放在同一个模块中。`load` 和 `save` 由你接到自己的数据库。

```js
async function answer(chatId, question, load, save) {
  const previous = await load(chatId)
  const result = await ai.advance({
    state: previous ?? undefined,
    question
  })
  await save(chatId, result.state)
  return result.text
}
```

新会话首次调用没有 `state`。以后每轮读取上次成功保存的状态。已有旧记录时，可用 `backend.js` 导出的 `readSource(jsonText)` 先把第 04 章的 JSON 转成初始状态。同一会话的两条消息如果同时进来，按顺序处理，避免后一份状态覆盖前一份。

Python 后端可以先跑 `python3 examples/call.py` 看离线结果，再参考里面的 `ask` 函数。它通过标准输入把一份 JSON 交给 `bridge.js`，从标准输出取回结果，不用另开一个 HTTP 服务。

接完以后用两个测试窗口验收。A 聊明信片，B 聊登录页。重启应用，再分别问「下一步做什么？」如果 B 开始写寄语，先查会话 ID 和历史查询条件。

## 06｜这条消息走了哪条路，扣了谁的钱？

最容易看走眼的时候，是同一个模型名同时出现在两个渠道里。别问模型「你是从哪来的」，用一次能对得上时间的请求来查。

1. **发之前**，记下渠道、模型、时间和对应平台的用量。测试时先关自动压缩，`PI_AUTO_AT=0`。
2. **只发一次**，例如 `npm run pi -- ask "给旧邮筒起个四字标题"`。终端看 `chatUsage` 和 `summaries`，后端看 `result.route`、`result.usage`。路由说明应用选了哪条路。
3. **发完以后**，去账号用量页、API 项目账单或中转活动记录，对照时间、模型和请求 ID（如果有）。账单可能延迟，先等记录出现。中转最终分给哪家上游，要看它提供的记录。

一份简化的回执可能长这样。

```json
{"input": 10000, "read": 8000, "write": 0, "output": 300}
```

这次一共输入 10,000 个 token，其中 8,000 个从缓存读取，读取占比 80%。输出是另外的 300 个。**别把 8,000 再加一遍，也别把 80% 当成省了 80% 的钱。** 缓存读写和普通输入可能各有价格。**实报**就是平台返回的真实用量，没有实报的字段，先当未知处理。

如果 `summaries` 里还有两项，就另看这两次摘要调用。可能这句话走 API，前面两次整理历史却走订阅。服务商没有提供单次明细时，只能确认到现有记录支持的程度。

## 07｜搬家后的装修

### 我想看看，这次到底发了什么

在模板里运行 `npm run pi -- preview`，能看到下一轮准备使用的固定指令、接续点和原文。它不包含你还没输入的新问题，也看不到服务商在另一端追加的内容。

我们自己做的面板把输入拆成六块。你可以用配套的 [`context-panel.html`](../context-panel/context-panel.html) 打开示例，点开「对话原文」，再切换请求看一看。

| 固定指令 | 接续摘要 | 对话原文 | 动态资料 | 工具定义 | 附件 |
| --- | --- | --- | --- | --- | --- |
| 3,850 | 2,250 | 22,300 | 1,650 | 3,150 | 1,800 |

这是演示数据，六项合计约 35,000，示例上游实报是 35,180。分项按本地规则估算，适合找出哪一块突然变长。总量和缓存看上游回执。纯文字模板没有附带工具和图片，别为了凑六项把同一段原文算两次。

### 长聊到什么程度才压缩？

我们踩过一次坑。上一轮实报还不到 10 万，下一轮却被本地估算提前送去压缩。摘要模型读了五万多 token，只回了 178 个。校验挡住了这份摘要，聊天也跟着卡住了。

所以这版模板把两个问题分开。**要不要压缩，看上一次有依据的实报。要分几段送去写摘要，看材料的大小。**

- `PI_AUTO_AT=0` 默认关闭。改成正整数后，上一轮实报输入达到阈值，下一次发消息前才有机会触发。切换渠道、模型、人格或接续点后，旧读数可能失效。
- `PI_KEEP_TURNS=8` 默认保留最近八个完整回合的原文。更早的完整回合才参与压缩。
- `PI_SEGMENT_BYTES=48000` 是每段新材料的字节预算，和 token 数不同。写第二段时会带上第一段生成的接续点，最后统一保存。

阈值要为下一条消息和模型输出留空间。上轮实报无法预知你下一条会粘贴多大的文件。第一次导入本来就很长的会话，也没有上轮读数可参考。

先用 `npm run pi -- plan` 看预计要发几次摘要请求。要实际生成才运行 `npm run pi -- compact`。只拿明信片做实验时，默认保留八轮会让计划显示 0 次，把测试会话的 `PI_KEEP_TURNS` 暂时设成 1 就容易看清了。

### 可以让别的模型写摘要吗？

可以。比如聊天用你已经配好的 API，摘要交给已登录的 Codex 账号入口。在 `.env` 加上这两项。

```dotenv
PI_SUMMARY_PROVIDER=openai-codex
PI_SUMMARY_MODEL=填该账号可用的完整模型ID
```

留空时默认沿用聊天渠道和模型。换了摘要服务商，旧原文和上一份接续点也会发到那边。改完先用一小段副本，检查改口、承诺、时间顺序是否保留。想调整摘要提示词，去看 `src/continuity.js` 的 `checkpointPrompt`。

### 缓存又断了，先从哪查？

拿一条命中的请求和紧接着的一条未命中的请求，从头往后比。先看模型和渠道有没有换，再看固定指令、工具顺序、时间戳、摘要和最近历史。最后把请求头的字段名和服务商文档逐字对一遍。

尤其是那个下划线。

前缀相同也可能遇到缓存过期、路由变化或服务端策略调整。通用 API 先沿用平台默认值。只有确认平台支持专用参数后，再单独测试缓存时长或 Flex。一次只改一项，保留前后两次回执。

## 08｜踩坑与急救手册

| 遇到什么 | 先做什么 |
| --- | --- |
| 找不到 `package.json` 或 `cli.js` | 看当前目录，进到能同时看到这两个文件的文件夹再运行 |
| 改了 `.env` 还是用原渠道 | 检查终端里是否已有同名环境变量。模板优先读取已有变量，常驻后端改完要重启 |
| 模型目录有名字，发不出去 | 本地目录不等于账号权限。核对账号、地区、模型 ID 和接口类型 |
| 中转返回 404 | 看最终请求路径有没有多一层 `/v1` 或重复 `/chat/completions` |
| 401 或 403 | 确认 Key 和地址来自同一平台，检查账号权限和授权是否过期 |
| 429 或额度不足 | 查对应渠道的限速和用量，先别连点重试 |
| 对方突然不记得了 | 用 `preview` 检查分界、摘要和最近原文，再查应用实际发出的请求 |
| 摘要过短、生成失败 | 先查 `status` 确认当前版本，再看 `plan`。已发出的摘要调用仍可能计费。可改用手写草稿 |
| 提示会话已存在 | 继续聊用 `ask`，重新试搬换一个 `PI_CHAT` |
| 预览里有资料，模型却答错 | 在副本里缩短无关上下文，保留关键原话再测。发给模型不等于模型一定采用 |

### 退回去，分三种情况

**只想撤销摘要**，用 `npm run pi -- status` 找版本，再用 `npm run pi -- restore 0` 回到原文，或把 0 换成上一次满意的版本。

**想带走记录**，运行 `npm run pi -- export postcard-backup.json`，文件名用一个没用过的名字。它导出完整原文和当前接续点。要保留所有摘要版本，另存 `data/会话名/state.json`，人格和外部记忆也单独备份。

**整个应用想切回去**，恢复原来的调用配置和数据副本。先核对试用期间产生的新消息，别让旧备份把它们盖掉。最后再用一个新会话导入导出的 JSON，确认自己真的能把记录读回来。

### 写在最后

当初为了找一个下划线，我在终端前看了很久的异世界鸟语。

现在如果那张明信片又被画成了灯塔，我会先点开这轮上下文，看看「灯塔已经拆了」那句话还在不在。

这大概就是我折腾这一圈，最想握在自己手里的东西。

---

### 查阅与版本

- [Pi 官方仓库与安装](https://github.com/earendil-works/pi/tree/main/packages/coding-agent) · [终端参数](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/cli.md) · [账号与套餐](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/subscriptions.md) · [兼容接口配置](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/models.md)
- [Claude Code 自动化](https://code.claude.com/docs/en/headless) · [Anthropic 认证说明](https://code.claude.com/docs/en/legal-and-compliance) · [Codex App Server](https://developers.openai.com/codex/app-server) · [Codex 套餐说明](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan)
- [Google Gemini API](https://ai.google.dev/gemini-api/docs) · [OpenRouter 计费说明](https://openrouter.ai/docs/faq)

示例只覆盖文本对话。官方 Pi 版本、套餐和渠道会更新，使用时请核对对应文档。
