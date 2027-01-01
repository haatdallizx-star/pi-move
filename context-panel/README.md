# Pi Move · 这一轮的 token 都花在哪了？

双击打开 [context-panel.html](./context-panel.html)。切换两次模拟请求，看看缓存读取怎么变，再点圆环旁的「对话原文」查看分项。也可以导入自己的 JSON。无需安装依赖、联网或填写密钥。

这是独立的 Web 组件。它展示应用传入的统计，不会自动读取 Pi CLI 会话。

## 嵌入自己的网页

把 panel.js 和 sample.json 放在网页旁，通过网站或本地开发服务器打开。

```html
<pi-context></pi-context>
<script type="module">
  import './panel.js'
  const panel = document.querySelector('pi-context')
  panel.data = await (await fetch('./sample.json')).json()
</script>
```

把 sample.json 换成自己应用的统计接口即可。每条记录对应一次模型请求。一轮对话里如果有多次调用，按时间顺序传数组，默认显示最后一次。

## 配合 Pi Move

把整个 context-panel 文件夹放到 backend.js 旁。以下示例在服务端运行。

```js
import { createBackend } from './backend.js'
import { withPanel } from './context-panel/receipt.js'
const ai = createBackend()
const {response, report} = await withPanel(ai, {
  system: '你是旅行助手。',
  messages: [{role:'user',content:'帮我整理行李清单。'}]
})
// response 是原有回复。将 report 交给前端的 panel.data。
```

使用 PI_PERSONA_FILE 且未显式设置 system 时，将同一份文件的文本作为 withPanel 的第三个参数，才能把它计入固定指令。这个适配器仅覆盖 generate 的纯文字输入。它不会发起额外请求。

## 其他后端

直接返回 [sample.json](./sample.json) 中的单个对象或数组。只传数值，不用上传聊天原文。也可以在自己的服务端用以下函数生成统计。

```js
import { receipt } from './receipt.js'
const report = receipt({
  system:'固定指令', checkpoint:'上次的摘要',
  messages:[{content:'你好'}], dynamic:'本轮检索结果',
  tools:[{name:'search'}], attachments:0
}, {input:540, read:256, output:42})
```

- input_tokens 是总输入，包含缓存读取。cached_input_tokens 是其中读取缓存的部分。output_tokens 是输出。按提供方口径先统一总输入，已包含的缓存不能再加一次。没有实报时传 null。
- sections 下的 fixed、summary、history、dynamic、tools、attachments 依次表示固定指令、接续摘要、对话原文、动态资料、工具定义、附件。同一段内容只归入一项。未知填 null，确实没有填 0。
- receipt 的缺省分项按空内容计。附件需自行传入估算数。默认按字符粗估文本和工具 JSON，不含消息封装或服务商额外注入。第三个参数可传自己的同步计数函数 text => tokenCount。分项比例以本地估算合计为分母，不能用于结算或判断何时压缩。

## 开发

用 Node.js 22 或更新版本执行 npm test。修改 panel.js 或 sample.json 后运行 npm run build 重建离线页面。采用 MIT 许可，见 LICENSE。
