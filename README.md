# Gemini Mermaid 图表

在 Google Gemini 网页里直接阅读 Mermaid 流程图和时序图。扩展会在回复中的代码块就地绘图，可以切回 Gemini 原有的源码和复制按钮。图表在浏览器本地生成。

A Chrome extension that renders Mermaid diagrams inline in Google Gemini chats, with source view, zoom, and layout tuned for Chinese labels.

![订单处理流程图，提交订单后分别核对配送地址和商品库存，确认后安排发货](docs/order-flow.png)

## 安装

需要桌面版 Chrome 130 或更高版本。

1. 下载 [v1.1.0 源码 ZIP](https://github.com/cxqiu55522211/gemini-mermaid-renderer/archive/refs/tags/v1.1.0.zip)，解压到准备长期保留的位置。也可以直接克隆此仓库。
2. 在 Chrome 地址栏打开 `chrome://extensions/`，开启右上角的「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择解压目录中的 **`extension` 子文件夹**。它里面直接包含 `manifest.json`。
4. 刷新已打开的 Gemini 对话。已有回复和后续新回复中的 Mermaid 代码块都会自动识别。

仓库已附带绘图引擎，安装时无需 Node.js、构建命令或 API Key。Chrome 会持续读取选中的文件夹，请保留它。

## 使用

可以让 Gemini 回答「请用 Mermaid 代码块画一张中文流程图，展示提交订单后如何分别核对配送地址和商品库存，再安排发货」。预览图对应的示例代码见[贡献指南](CONTRIBUTING.md#手动验证改动)。

| 操作 | 效果 |
| --- | --- |
| 查看源码 / 查看图表 | 在图表与 Gemini 原有代码块之间切换，方便复制或核对原文。 |
| 放大 | 在独立视图中打开图表，用 ＋ / − 读细节，点「适应窗口」看全图，按 Esc 返回对话。 |
| 阅读较大的流程图 | 多行说明靠左排列。高图随页面滚动，窄窗口可横向查看宽图。 |

回复正在生成时，扩展会等代码短暂停顿再绘图。如果代码还没写完或存在语法错误，源码会保留，可以展开错误详情。代码更新后会自动重试。

## 识别范围与权限

- 扩展运行在 `https://gemini.google.com/*`。它优先识别标为 `mermaid` 的代码块，也识别以 `flowchart LR`、`sequenceDiagram` 等常见声明开头的无语言标签代码块。
- 单个图表最多 50,000 个字符，使用随包的 Mermaid 12.4.1 生成静态 SVG 图像。图中的交互回调不会执行。
- `offscreen` 权限用于在 Chrome 的隐藏扩展文档中测量文字、排版节点并生成 SVG。扩展不保存对话历史，不把代码发送给第三方绘图服务，也不收集遥测数据。

## 更新与排查

- **更新已安装的版本**：用新版 `extension/` 中的文件覆盖 Chrome 原先加载的扩展目录。在 `chrome://extensions/` 点击扩展卡片上的重新加载按钮，再刷新 Gemini 页面。通过 Git 克隆安装的用户可以在原仓库中更新到目标版本，再做同样的重新加载。
- **仍然只看到代码**：先确认扩展已启用，并刷新当前标签页。检查回复中是否有独立的 Mermaid 代码块；如果输出为普通段落，可以让 Gemini 用标为 `mermaid` 的代码块重新输出。
- **提示「暂时无法绘图」**：展开原因，检查 Mermaid 语法是否完整。反馈兼容性问题时，请附 Chrome 版本和可公开的最小示例。[提交 Issue](https://github.com/cxqiu55522211/gemini-mermaid-renderer/issues)

## 开发与许可

开发入口和回归检查见[贡献指南](CONTRIBUTING.md)。扩展自身采用 [MIT License](LICENSE)。随包 Mermaid 的版本、来源、校验值和许可见[第三方说明](THIRD_PARTY_NOTICES.md)。

本项目由社区独立维护，与 Google 无隶属关系。
