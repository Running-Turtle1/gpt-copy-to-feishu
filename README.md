# GPT Copy to Feishu

[![Latest release](https://img.shields.io/github/v/release/Running-Turtle1/gpt-copy-to-feishu)](https://github.com/Running-Turtle1/gpt-copy-to-feishu/releases/latest)
[![GitHub downloads for the latest release](https://img.shields.io/github/downloads/Running-Turtle1/gpt-copy-to-feishu/latest/total)](https://github.com/Running-Turtle1/gpt-copy-to-feishu/releases/latest)

**Copy the part of a ChatGPT answer you need into Feishu Docs, with inline LaTeX and Markdown tables.**

[Download the extension](https://github.com/Running-Turtle1/gpt-copy-to-feishu/releases/latest) · [中文说明](#中文说明) · [Report an issue](https://github.com/Running-Turtle1/gpt-copy-to-feishu/issues)

Select a paragraph, an equation or a few table rows in ChatGPT. Press **Option + Shift + C** on macOS or **Alt + Shift + C** on Windows and Linux, then paste into Feishu. Regular copy shortcuts keep their usual behavior by default.

## Install

1. Under **Assets** in the [latest release](https://github.com/Running-Turtle1/gpt-copy-to-feishu/releases/latest), download the ZIP whose name starts with `gpt-copy-to-feishu-`. Extract it to a folder you plan to keep.
2. Open `chrome://extensions` in desktop Chrome and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`. Refresh any open ChatGPT tabs.

To try the converter before installing, open `demo.html` from the extracted folder. Drag across part of the example answer and inspect the Markdown preview. The extension settings and menus are in Chinese.

## How it works

| What you want | What to do |
| --- | --- |
| A passage or part of a table | Select it within a single answer and click **复制到飞书** or use the shortcut. |
| One equation or a whole table | Right-click the equation or a table cell and choose **复制所在公式或整张表格**. Clicking an equation inside a table selects the equation. |
| A complete answer | Right-click the answer and choose **复制整条回答到飞书**. |
| Markdown you already have | Open the extension, choose **手动转换**, paste your text and copy the result. |

The extension reads LaTeX from rendered equations and wraps it in `$$…$$`. It joins display equations to surrounding text when possible and keeps explicit TeX line breaks, code blocks and inline code intact. For example, the following fragment

```text
The loss is
\[
L = \frac{1}{N}\sum_i |y_i-\hat y_i|
\]
where \(N\) is the sample count.
```

copies as

```text
The loss is $$L = \frac{1}{N}\sum_i |y_i-\hat y_i|$$ where $$N$$ is the sample count.
```

The default table mode copies Markdown as plain text. Use **表格代码块** if your editor automatically turns pipe syntax into a table. **飞书可编辑表格** also sends HTML for editors that accept rich tables. Feishu controls the final rendering, and equations inside cells may remain as source text.

## 中文说明

**从 ChatGPT 摘录一段话、一个公式或几行表格，直接粘贴到飞书云文档。** 默认将 `\(...\)` 和 `\[...\]` 转成 `$$…$$`，尽量让公式和说明文字在同一行，并去掉标题下和表格前多余的空行。

1. 从 [最新发行版](https://github.com/Running-Turtle1/gpt-copy-to-feishu/releases/latest) 的 **Assets** 下载文件名以 `gpt-copy-to-feishu-` 开头的 ZIP，解压到固定位置。
2. 在 Chrome 打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择含 `manifest.json` 的文件夹。
3. 刷新 ChatGPT，在同一条回答内选中内容，点「复制到飞书」或按 **⌥⇧C**（Windows 和 Linux 用 **Alt + Shift + C**），然后到飞书粘贴。

右键可以复制单个公式、整张表格或整条回答。也可以先打开解压目录中的 `demo.html`，离线体验选区复制。

| 表格格式 | 粘贴效果 |
| --- | --- |
| Markdown 竖线源码（默认） | 复制纯文本，保留表头、竖线和分隔行。选中多行时，以选中的第一行作为表头。 |
| 表格代码块 | 把表格源码放进代码块，适合飞书自动解析竖线表格的情况。 |
| 飞书可编辑表格 | 同时提供 HTML 表格，实际样式取决于飞书，单元格内的公式可能保留为源码。 |

在扩展的「复制设置」里，可以调整公式合行、空行、单美元公式和普通复制快捷键。默认保留 `⌘C` 或 `Ctrl+C` 的原有行为。升级时，用新文件覆盖原目录里的文件，在扩展管理页点「重新加载」，再刷新 ChatGPT。

## Privacy and compatibility

Conversion runs locally on `chatgpt.com` and `chat.openai.com`. The extension stores only preferences, adds context menus and writes to the clipboard. It does not read the system clipboard, upload selections or run on Feishu pages.

Images are represented by alt text when available. Charts, merged cells and interactive cards may lose formatting. ChatGPT page changes can affect selection and equation extraction. See [testing and troubleshooting](TESTING.md).

## Build and test

The extension loads directly from the repository root. For development, use Node.js 22+ and Python 3.9+. No package installation is needed.

```sh
node --test tests/*.test.cjs
python3 build.py
```

The build produces a versioned ZIP in `dist/`. Maintainers can run **Publish Chrome extension** from the Actions tab on `main` to test, package and publish the version in `manifest.json`. The downloads badge counts the latest release's uploaded assets.

## Credits

The optional rich-text modes use [Marked](https://github.com/markedjs/marked) 17.0.5, bundled with its [license](vendor/marked-LICENSE.md). The optional HTML table mode draws on [Feishu table import compatibility notes](https://github.com/YijiaQian/chatgpt-feishu-copy/blob/main/docs/PRD.zh-CN.md). This is an independent extension.
