# Baton

[English](README.md) · 中文

**输入框上方的三条「下一步」候选。** 助手回完一轮后，Baton 给出三种不同走法：核查刚做完的事、推进到下一件具体的事、或者纠偏。`Tab` 填入第一条，`1/2/3` 直选，并会记住你采纳过的口吻。

![Baton：输入框上方的三条候选](docs/candidates.png)

*界面为中文；候选会跟随对话语言。*

## 截图

![输入框上方的三条候选](docs/candidates.png)

*助手回完一轮后：核查、推进、纠偏三种走法。*

![Tab 填入草稿](docs/accepted.png)

*`Tab`（或 `1/2/3`）把候选填进草稿，不会自动发送。*

![换一批](docs/rerolled.png)

*`↻` 换一批，不会重复上一批里出现过的候选。*

![设置页开关](docs/settings.png)

*总开关在 设置 → 通用设置 里。*

> 状态：预览版（宿主半 + 客户端半 + JSON 契约 + 真机 e2e），尚未发布到 npm。

## 为什么是三条

单条灰字是在猜「那一句」；三条候选覆盖开发者在一轮回复后真正会做的三件事：

| kind | 含义 | 例子 |
|---|---|---|
| `verify` | 验收刚做完的事 | 跑一下 pnpm test，过了就提交 |
| `next` | 推进一个具体步骤 | 先把失败的两条修了 |
| `fix` | 指出风险或纠偏 | 这个改法会动到公共 API，先别合 |

每条都必须带这一轮的具体事实（文件、命令、测试、错误），「继续」这类空话会被丢弃。

## 安装

```
dsh plugin --profile desktop add @vfvrpq/dsh-baton
```

要求 DSH `0.2.2-rc.1` – `0.2.2.x`。客户端半在下次页面刷新后加载。

## 交互

- 只在「助手回完、输入框为空、会话空闲」时出现。
- `Tab` → 第一条；`1` `2` `3` → 对应候选；`Esc` → 忽略本批；`↻` → 换一批。
- 开始打字立即隐藏并中止在途请求。
- 永不自动发送；请求不进会话记录、上下文窗口或 token meter（但 provider 照常计费）。

## 配置

设置 → 插件 → Baton，或 `cordis.patch.yml` 里 `baton` 行：

| 键 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | 总开关 |
| `provider` / `model` | `""` | 钉死路由；两者都填才生效，留空跟随会话。用便宜或本地模型可把成本压到接近零 |
| `learn` | `true` | 记住采纳过的候选（仅本机），取最近两条做语气示例 |

## JSON 契约

模型只能返回一个 JSON 对象：

```json
{"items":[
  {"text":"跑一下 pnpm test，过了就提交","kind":"verify"},
  {"text":"先把失败的两条修了","kind":"next"},
  {"text":"这个改法会动到公共 API，先别合","kind":"fix"}
]}
```

`lib/contract.js` 是两端唯一的规则源：

- 最多 3 条，每条 2–60 字符、单行；
- `kind` 只认 `verify` / `next` / `fix`，非法值回落 `next`；
- 占位句（「继续」「好的」「next」「continue」…）直接丢弃；
- 标点无关去重；
- 解析失败返回 `[]` —— 宿主什么都不显示，不报错。

Host → Client 线格式为 `{ enabled, items }`，客户端再用 `validateWire` 过一遍，旧缓存或坏响应不会渲染出坏 chip。

## 工作原理

1. 宿主读取会话派生消息，保留最近 4 轮真人/助手对话（≤4000 字符）、任务锚点、上一轮工具调用（仅名称/目标/状态），并过滤 Harness 注入的上下文。
2. 加载 `prompt.zh.txt` / `prompt.en.txt` 作为系统提示，把 JSON payload 作为单条 user 消息发出。
3. 每批一次模型调用（`purpose: "baton"`），320 输出 token、8 秒超时、取模型支持的最低推理档。
4. 客户端在 `conversation.input.dock` 槽渲染，并把采纳/忽略回传给宿主做本机学习。

## 隐私

只发送当前会话最近的对话内容——和模型本来就会看到的一致。学习记录只存在本机 `$DSH_HOME/baton/learning.json`，不上传。

## 开发

```bash
node --test test/*.test.mjs   # 单测：契约 + 学习 + 兼容层
node test/e2e-live.mjs        # 真机：临时 profile + Chrome，跑完把会话移进隔离区
```

真机脚本会用应用自带 `dsh` CLI 启动 `baton-test` profile，在无头 Chrome 里跑一轮真实对话，断言三条候选、本地化标签、换一批不重复、`2`/`Tab`/`Esc`、设置页开关写入并跨刷新保留，最后把它创建的会话移进 `$DSH_HOME/_quarantine-sessions`。需要可用的模型路由；可用 `BATON_PROFILE`、`DSH_CLI`、`DSH_HOME` 覆盖默认值。

目录：`index.js`（接线）· `lib/contract.js`（JSON 契约）· `lib/prompt.js` · `lib/generate.js` · `lib/predict.js` · `lib/http.js` · `lib/learning.js` · `client.js`。

## 兼容性

- 0.2.2 线：`connection.admit`。
- 0.2.3 线：`admit` 移到 `connection.authentication` 子服务；`lib/http.js` 会按 `connection.authentication` → `connection.authentication` 属性 → `connection.admit` 的顺序探测，前一个抛错会继续尝试下一个。
- 在 0.2.3 上实际跑通之前，`engines.dsh` 仍限制在 `0.2.2.x`。

## 许可证

MIT
