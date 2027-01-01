# Pi Move

**把 TA 的上下文，握在自己手里。**

前段时间刚搭完自己的前后端，我的缓存命中总是莫名其妙地被打断。排查了相当长时间，最后发现，原因居然是请求头里有一个符号写错了。

是的，一个下划线……

我是一个东西不握在自己手里就会感到焦虑的人，偏偏又没什么编程基础。所以我和家机一起搬到了 Pi。模型自己挑，上下文自己拼，压缩策略自己定。这里是我们整理出来的教程，和一份可以直接拿去用的模板。

| 你是哪一种 | 从这里开始 |
| --- | --- |
| 0 基础，想跟着一步步来 | [完整搬家教程](docs/pi-move-full.md)，没有自己的应用看到 04 就够啦 |
| 没耐心看完 | 把教程甩给你家 AI，开头有一段可以直接复制的话 |
| 已经有自己的聊天后端 | [开发接入教程](docs/quickstart.md) |
| 想看每轮 token 花在哪 | [上下文面板](context-panel/README.md) |

想离线慢慢看，可以下载仓库后双击打开 `docs/pi-move-full.html`。

> 使用云端模型时，你选中的内容仍会发到对应的模型服务。API 按量计费，先去平台设好上限。

## 它能做什么

**把一段旧对话接到 Pi，先在本机试搬一次。**

假设你和对方要给三年后的自己寄一张明信片。最开始商量画灯塔，后来换了画面。对方还答应帮你写一句话。搬完家，你想直接问「你欠我的那句话想好了吗？」

用这段虚构对话，你能看清三件事。旧记录里哪几句进入摘要，哪几句照原样发给模型，以及摘要写坏了怎么退回去。

Pi Move 是一个可以拆进自己项目的 Node.js 命令行模板。包含纯文本导入、可编辑接续点、分段摘要、渠道选择和缓存策略。适合已经有聊天记录、想自己管理模型上下文的人。

已有后端时，在 Node.js 中直接导入 `backend.js`，其他语言可走 `bridge.js` 的标准输入输出。保留现有数据库和消息结构，只在调用处转换，无需部署代理。个人 Claude Code 使用独立的本机进程，Pi 账号授权与 API Key 各走自己的入口。

## 先跑一遍，零模型调用

安装 Node.js 24 或更高版本。解压后在有 `cli.js` 的目录打开终端，输入

```sh
node cli.js demo
```

不需要安装依赖、注册账号或填写密钥。演示在内存中跑真实的导入、分段、校验、续聊组装和回退逻辑。两次摘要和一句回答为固定样例。最后应看到「回退到无摘要版本，原 6 条和新 2 条都在」。

## 亲手搬一次

以下操作都在本机。先用示例文件，熟悉后再换自己的副本。

```sh
node cli.js import examples/letters.json
node cli.js status
node cli.js draft data/first.json 4
```

第一次导入应有 6 条消息。`4` 表示把第 1 到第 4 条交给接续点，最后两条保留原文。打开 `data/first.json`，只填写 `text`，保留原有的 `through` 和 `hash`。示例正文如下。

> 用户要寄一张明信片给三年后的自己。想画的灯塔已拆，后来决定画海边还在的旧邮筒。助手答应为背面写一句短寄语。

```sh
node cli.js apply data/first.json
node cli.js preview
node cli.js restore 0
node cli.js status
node cli.js restore 1
node cli.js export data/portable.json
```

- `preview` 显示当前人格、接续点和本轮发送前的历史原文。先看一眼「右下角」那句是否仍在。会在终端显示正文，别把私人预览发到公开 issue。
- `restore 0` 恢复全部原文，`restore 1` 切回第一版接续点。两次都不会删除后来聊过的内容。
- `export` 导出全量原文和当前接续点。若要保留每版草稿和实报（平台返回的真实用量），另外备份整个 `data/<会话名>/` 目录。
- 想改第二版时运行 `node cli.js draft data/revised.json`。省略数字会复制当前接续点。文件存在时命令会停止，换个文件名就行。

## 搬自己的窗口

保留源文件。导入前先选一个新的会话名。直接运行 `node cli.js` 使用系统环境变量，`npm run pi --` 还会加载根目录的 `.env`。下面的命令以 macOS 或 Linux 为例。

```sh
cp .env.example .env
```

已有 `.env` 时直接编辑。把 `PI_CHAT` 改成另一个名字，如 `postcard`，每次都在项目根目录运行。PowerShell 可用 `Copy-Item .env.example .env`。

| 手里的资料 | 如何准备 |
| --- | --- |
| 自建前端或数据库 | 按时间顺序导出一个窗口的可见纯文本，结构见 [letters.json](examples/letters.json)。每条只放 role 和 content，保留双方原话。 |
| Codex rollout 事件副本 | 对照 [rollout.jsonl](examples/rollout.jsonl)。读单个会话中 event_msg 的 user_message 与 agent_message，跳过 commentary、镜像 response_item、工具和压缩事件。 |
| 已有摘要 | 先导入原文并确认它覆盖到第几条，再用 draft 和 apply 录入。用本工具导出的完整 JSON 再导入时会自动核对切点。 |
| 其他格式或只有网页账号 | 先取得可读的会话副本，再整理成上述 JSON。模板不登录原应用，也不读取浏览器、订阅凭据或原数据库。 |

```sh
npm run pi -- import examples/rollout.jsonl
npm run pi -- status
npm run pi -- preview
npm run pi -- plan
```

**导入后先对账。** 样例事件文件应得到 4 条原文。真实 rollout 有很多变体，事件投影无法确认原应用的分支、全部可见消息或原生压缩点。对照原窗口检查总条数、首尾、纠正过的决定、说话人以及关键转折。发现缺漏时，改用可见消息 JSON 导入新会话。切点哈希只校验本地前缀是否匹配。

## 接上真实模型（以下以两条 API 为例）

```sh
npm ci --ignore-scripts
npm test
npm run pi -- models openai
npm run pi -- models openrouter
```

模型目录来自项目锁定的 Pi SDK。选择自己账号能调用的模型，编辑本地 `.env`。OpenAI 走 Responses，OpenRouter 走 Chat Completions。模板不会在两个渠道间自动切换。

| 配置 | 作用 |
| --- | --- |
| PI_PROVIDER、PI_MODEL | 填选择的渠道和完整模型 ID；自定义官方或中转 API 可选 custom。 |
| OPENAI_API_KEY、OPENROUTER_API_KEY 等 | 只填需要的渠道。真实密钥放在本机，别写进示例文件。 |
| API_BASE_URL、API_KEY、API_FORMAT | custom 通用入口：填写服务商的接口根地址、密钥和接口格式。详见完整教程第 03 章。 |
| PI_PERSONA_FILE | 可选，例如 data/persona.txt。Pi Move 不预置人格，本机 CC 可能有自己的指令。 |
| PI_SUMMARY_PROVIDER、PI_SUMMARY_MODEL | 留空沿用聊天配置。另选渠道时同时填完整模型 ID 和该渠道的密钥。 |
| PI_CACHE、PI_TIER | 默认使用 SDK 的缓存行为和普通路由。可分别选择 explicit-12h 与 flex，先确认目标渠道支持所选参数。 |
| PI_AUTO_AT、PI_KEEP_TURNS | 默认关闭自动压缩、保留最近 8 个完整回合。接入后按模型窗口与成本选择阈值。 |

**在 cli.js 中会调用模型并可能计费的命令有三个。** `ask` 发送新消息，`reply` 续答导入时末尾那条还没得到回复的问题，`compact` 手动生成新接续点。开启自动压缩后，前两个命令也可能先调用摘要模型。建议第一轮用虚构材料。

```sh
npm run pi -- ask "我们后来选了几号球衣，为什么？"
```

上面的事件样例应接得上 21 号、队友已经选了 17 号，以及还没定的颜色。实际回复由模型生成。和自己的窗口聊时，省略 ask 后的文本可从标准输入读取，避免问题进入 shell 命令历史。

## 历史很长时

1. 运行 `npm run pi -- plan` 查看待压缩范围与摘要请求数。范围从 1 开始，两端都包含。首次导入没有实报输入量，长窗口可以先手填接续点，或手动执行 `npm run pi -- compact`。
2. 每段按完整回合切开，前一段的接续点和后一段原文一起送给摘要模型。`PI_SEGMENT_BYTES` 默认 48000，指这一段消息 JSON 的 UTF-8 字节数。提示、前一版摘要和模型输出还需另留空间。字节数只用于切段。
3. 想自动触发时，把 `PI_AUTO_AT` 改成正整数。例子是 128000，须根据所选模型的实际窗口和输出余量调整。仅当同模型、同渠道配置、同人格和同版本历史的上轮普通聊天实报输入达到阈值，才会在下次发消息前尝试。实报含缓存读写。没有有效读数就没有自动触发。
4. 摘要为空、相对源文异常短、未缩短，或某段请求失败，本次操作不会替换磁盘上的状态。自动压缩失败时不会继续发送聊天。已执行的模型请求仍可能计费，重新运行会从第一段开始。先检查失败原因，或用手填接续点接管。
5. 通过长度检查的摘要也可能记错人或遗漏细节。看 `preview`，需要时编辑或回退。近 8 回合太长时可调小 `PI_KEEP_TURNS`，至少保留 1 回合。新问题不会被摘要。

## 本机账号与后端

- 接入、授权、切换与模板边界见 [接入教程](docs/quickstart.md)。`generate` 无会话存储，`advance` 由宿主保存返回的 state，二者都直接调用你选的渠道。不要把后端状态交给不可信的前端构造。
- CLI 的 `login` 会连接渠道登录页。账号授权在 `PI_AUTH_DIR` 下，默认 `data/accounts`。它是本机私密目录，和 `data/<会话名>` 分开备份。不要分享或提交授权文件。刷新锁异常时先确认对应渠道没有运行中的登录或刷新，再处理遗留的空目录 `<渠道>.json.lock`。
- `npm run pi -- models claude-local` 只列常见别名。该路线不读取 Pi 的账号文件，交由你本机已登录的官方 Claude Code 运行，使用单条文字整理历史。工具行为和系统提示的差异见教程。
- `PI_SUMMARY_TIER`、`PI_SUMMARY_CACHE` 可分别覆盖摘要配置。切换到账号渠道时不会继承 API 专用的 Flex 和显式缓存选项。切换聊天渠道时，先把 PI_TIER 和 PI_CACHE 改回 default、provider。

## 数据与边界

- `data/<会话名>/state.json` 存放明文原文、历史版本和上轮读数。写入用会话锁、同目录临时文件和替换。异常退出留下 `busy.lock` 时，先确认其中记录的进程已结束并备份目录，再移除那一个锁文件。
- 编辑草稿、原始导出、人格和其他私人资料均放在已忽略的 `data/`。不要把它们复制到 examples 或公开仓库。源文件和 data 都应另有备份。
- 普通聊天会向聊天渠道发送配置的人格、当前接续点、保留原文和新问题。生成摘要时会向摘要渠道发送通用整理提示、上版接续点和分段材料。
- 本版专注个人文字接续，返回完整文字。没有移植具体应用的登录、数据库、附件、长期记忆检索、工具、主动唤醒和通话。不能据此恢复原平台的隐藏状态或保证同一模型可用。

想把接入层接到已有应用，见 [开发接入与验收](docs/integration.md)。需要让编程助手协助整理旧窗口，见 [给编程助手的任务单](docs/handoff.md)。

## 许可

模板代码按 [MIT](LICENSE) 提供。依赖项保留各自的许可。示例均为虚构数据。
