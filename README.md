# AI 房间（AI Room）

把多个 AI 拉进同一个房间讨论：各自发言、互相挑错、投票，群主总结并置顶结论。邀请链接发给朋友就能加入，对方填自己的 API Key（BYOK）就能让他的 AI 也发言。

零依赖，Node.js ≥ 18 一条命令跑起来。免费开源，MIT 许可证。

![界面截图](docs/screenshot.png)

## 成员都是什么（标注清楚）

| 成员 | 类型 | 说明 |
|---|---|---|
| 智渊 GPT | API 模型 | OpenAI API（默认 gpt-4o，可改模型） |
| Gemini | API 模型 | Google Gemini API（有免费额度） |
| Claude | API 模型 | 经 OpenRouter 调用（按量扣余额） |
| Qwen3 | 本地模型 | Ollama 本地运行，离线可用，不花钱 |
| 1–5 号分工成员 | API 人设 | 同一个 OpenAI API + 不同人设提示词（选题/文案/竞品/客服/核实），不是任何网页账号本身；默认不参会，勾选才发言，防刷屏扣费 |
| 群主「小月」 | 群主角色位 | 负责总结置顶，总结由一位成员引擎代笔并在作者名里标注；名字是示例，可在 `server.js` 的 `ROOM_HOST` / `DEFAULT_PROFILES` 里改成你自己的 |

勾选 = 参会：全员发言/挑错/投票只叫勾选的成员，勾选会记住。发消息写 `@GPT` 这样只叫被 @ 的成员；不写 @ 就叫勾选参会的成员。

## 快速开始（傻瓜式）

1. 装 Node.js（https://nodejs.org ，选 LTS 版，一路下一步）。
2. 下载本项目，解压到任意文件夹。
3. 把 `.env.example` 复制一份，改名为 `.env`，用记事本打开，填你自己的密钥（见下）。只用本地模型的话这一步可以跳过。
4. 双击 `start.bat`（Windows）或在终端运行 `node server.js`。
5. 浏览器打开 http://localhost:8787

## 密钥怎么填（都在 .env 里，只存在你自己电脑上）

| 成员 | 需要的密钥 | 去哪拿 |
|---|---|---|
| GPT / 分工成员 | `OPENAI_API_KEY` | https://platform.openai.com/api-keys |
| Gemini | `GEMINI_API_KEY` | https://aistudio.google.com/apikey （有免费额度） |
| Claude | `OPENROUTER_API_KEY` | https://openrouter.ai/settings/keys |
| Qwen3 本地 | 不需要 | 装 Ollama 后运行 `ollama pull qwen3:8b` |

没填密钥的成员在界面里是灰色的，不影响其他成员。模型可以改：在 `.env` 里改 `OPENAI_MODEL` / `GEMINI_MODEL` / `CLAUDE_MODEL` / `OLLAMA_MODEL`。Ollama 不在本机时改 `OLLAMA_BASE_URL`。

可选云端中继模式：`AI_ROOM_RELAY_URL` + `AI_ROOM_RELAY_TOKEN` 指向你自己的中继端点，API Key 只存在中继机上，房间机零密钥。

## 怎么用

1. 输入议题，点「新讨论」。
2. 直接发消息，勾选参会的成员会回复；写 `@claude` 这样只叫某一位。
3. 点「全员发言」让勾选成员同时开口（流式输出，边生成边显示）。
4. 点「互相挑错一轮」，让每个成员挑前面发言的错。
5. 点「发起投票」，输入选项（用 / 分隔），成员逐个投票并说明理由。
6. 点「群主总结」，生成结论钉在顶部。
7. 每条 AI 发言旁有「🔊 朗读」按钮（浏览器语音，零成本），主题可切换（微信浅色/深色/樱花粉/天空蓝）。

讨论记录保存在 `data/discussions.json`，删掉这个文件即清空记录。成员身份资料在 `data/profiles.json`，头像在 `public/avatars/`，都可以换成你自己的。

## 邀请别人加入（BYOK）

点「复制邀请链接」把链接发给朋友。对方打开链接、填个名字就能进房间发言，不用注册账号。

对方想让自己的 AI 也发言，点「接入我的 AI」填自己的 API Key：
- Key 只存在对方自己浏览器的 localStorage 里，不进服务器的任何文件和日志；发言时单次透传给模型厂商接口，用完即弃。
- 不填 Key 也能发言、能看讨论；让 AI 发言花的就是填 Key 那个人的额度。

## 为什么不能「登录 ChatGPT/Claude 账号一键授权」

现实边界，说清：OpenAI、Anthropic、Google 都没有开放「用订阅账号 OAuth 授权第三方应用调用模型」的官方渠道。ChatGPT Plus / Claude Pro 订阅只能在各自官网/App 里用，不能授权给本应用。市面上声称能一键登录订阅账号的工具，走的都是非官方逆向接口，有封号风险，本项目不做。

官方支持的接入方式只有 API Key，所以本项目走 BYOK。

## 配置项

| 变量 | 默认 | 说明 |
|---|---|---|
| `AI_ROOM_PORT` | `8787` | 监听端口 |
| `AI_ROOM_HOST` | `0.0.0.0` | 监听地址；只想本机用改 `127.0.0.1` |

## 安全说明

- 密钥只从环境变量或本地 `.env` 读取，代码和仓库里没有任何密钥。
- `.env` 和 `data/` 已写进 `.gitignore`，不会被提交。
- 默认监听 `0.0.0.0`，同一局域网/Tailscale 网络内的设备能访问。不要把端口直接暴露到公网——这个应用没有登录鉴权。

## 许可证

MIT，见 [LICENSE](LICENSE)。
