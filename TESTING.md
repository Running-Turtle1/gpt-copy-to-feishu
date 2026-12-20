# Testing and troubleshooting

## Local checks

Run `node --test tests/*.test.cjs` and `python3 build.py` from the repository root. The tests cover Markdown and LaTeX conversion, selection boundaries, context menus and clipboard formats using local fixtures. The build checks the extension entry points and verifies the resulting ZIP.

## Browser checks

1. Extract the ZIP and open `demo.html` in Chrome. Select a few words in the first paragraph, then select an equation. Check that only the selected words or one complete formula appear in the preview.
2. Select the last two rows of the sample table. The output should contain the selected rows and a Markdown separator, with no unselected header or earlier rows.
3. Load the unpacked extension and refresh ChatGPT. Select a passage in one answer, then click **复制到飞书**. Paste into a plain text editor to inspect the Markdown before pasting into a blank Feishu document.
4. Check **Option + Shift + C** on macOS or **Alt + Shift + C** on Windows and Linux. Confirm that ordinary copy still works in the message input.
5. Test the three table formats with the same selection. Check that copying a code block preserves internal blank lines and dollar signs.

The automated suite does not cover live ChatGPT or Feishu pages.

## 常见问题

- **选区按钮没出现**　确认已加载含 `manifest.json` 的目录，扩展可访问当前 ChatGPT 站点，并刷新页面。在同一条回答的正文内划选，输入框不触发转换。
- **飞书把竖线转成了表格**　在扩展设置中使用「表格代码块」，然后普通粘贴。想保留源码时也可以先在飞书创建代码块。
- **公式仍显示为源码**　确认公式两端各有两个美元符号，且符号内侧没有多余空格。可尝试删掉最后一个 `$` 再输入一次。详见[飞书公式说明](https://www.feishu.cn/hc/zh-CN/articles/894598450617)。
- **公式只选了一部分**　有 LaTeX 源码的已渲染公式会按一个整体提取。手动转换纯文本时，请同时选中一对完整的定界符。
- **还有部分空行**　检查「去掉多余空行」是否开启。代码块内部、表格与后文之间等位置会保留必要的空行，以免下一段被识别成表格数据。
- **升级后出现两个按钮**　只保留一个启用的版本，重新加载扩展并刷新 ChatGPT。

When [reporting an issue](https://github.com/Running-Turtle1/gpt-copy-to-feishu/issues), include your Chrome version, OS, table mode, a short sample and the expected output. Remove private content from examples and screenshots.
