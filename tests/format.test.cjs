'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dir = path.join(__dirname, '..');
globalThis.marked = require('../vendor/marked.umd.js');
require('../math.js');
require('../format.js');
const F = globalThis.FCformat;
const raw = String.raw;
const source = raw`平均绝对误差为

\[
\mathrm{MAE} = \frac{1}{N}
\sum_i |y_i-\hat y_i|
\]

，其中 \(N\) 是样本数。

| 方法 | MAE |
| --- | --- |
| A | 1.25 |
| B | 0.86 |`;

test('默认提供且只提供 Markdown 纯文本，不改变已有竖线表格', () => {
  const r = F.convert(source);
  assert.equal(r.html, '');
  assert.equal(r.plain, raw`平均绝对误差为$$\mathrm{MAE} = \frac{1}{N} \sum_i |y_i-\hat y_i|$$，其中 $$N$$ 是样本数。
| 方法 | MAE |
| --- | --- |
| A | 1.25 |
| B | 0.86 |`);
  assert.equal(F.convert(r.plain).plain, r.plain);
  assert.deepEqual(r.stats,{formulas:2,tables:1});
});
test('剪贴板事件清除来源的 HTML，不写入多余格式',() => {
  const data = new Map([['text/html','<table>old</table>']]);
  let stopped = false;
  F.setEvent({clipboardData:{clearData:()=>data.clear(),setData:(k,v)=>data.set(k,v)},
    preventDefault(){stopped = true;},stopImmediatePropagation(){}}, F.convert(source));
  assert.deepEqual([...data.keys()],['text/plain']);
  assert.equal(data.get('text/plain'), F.convert(source).plain);
  assert.equal(stopped, true);
});
test('防解析模式只给表格加代码块，保留原始双美元',() => {
  const r = F.convert(source,{mode:'literal'});
  assert.match(r.html,/<pre><code>\| 方法 \| MAE \|\n\| --- \| --- \|/);
  assert.match(r.html,/<p>平均绝对误差为\$\$/);
  assert.ok(!r.html.includes('<table'));
  assert.equal(r.plain, F.convert(source).plain);
  assert.equal(F.convert('只有文字',{mode:'literal'}).html,'');
});
test('富文本只生成允许的标签，保持表格中的公式和代码',() => {
  const mixed = raw`| 项目 | 结果 |
|---|---|
| MAE | \( |x| < 3 \) |
| 比较 | A\|B |` + '\n| 代码 | \x60a\\|b\x60 |';
  const r = F.convert(mixed,{mode:'rich'});
  assert.match(r.html, /<table class="ace-table"/);
  assert.equal((r.html.match(/<td /g)||[]).length,6);
  assert.ok(r.html.includes('$$|x| &lt; 3$$'));
  assert.ok(r.html.includes('A|B'));
  assert.ok(r.html.includes('<code>a|b</code>'));
  assert.doesNotMatch(r.html,/[\ue000-\uf8ff]/);
});
test('输入的 HTML、不可信链接和图片地址不会生成可执行或远程媒体节点', () => {
  const input = '<script>bad</script>\n\n[link](javascript:bad) ![test](https://example.org/t)\n\n' +
    raw`\[a < b \text{<img onerror=x>} \]`;
  const r = F.convert(input,{mode:'rich'});
  assert.doesNotMatch(r.html,/<script|<img|href="javascript/i);
  assert.match(r.html,/&lt;img/);
  assert.equal(F.convert('## 标题\n\n**粗体**',{mode:'rich'}).html,
      '<div><h2>标题</h2><p><strong>粗体</strong></p></div>');
});
test('选项默认值与空输入处理', () => {
  const p = F.prefs({mode:'other',auto:'true'});
  assert.deepEqual(p,{mode:'md',tight:true,inline:true,auto:false,float:true,single:false});
  assert.throws(()=>F.convert(' \n '));
  assert.equal(F.convert('给出\n\\[x\\]',{inline:false}).plain,'给出\n$$x$$');
});
test('扩展入口完整，脚本按清单顺序可加载，无剪贴板读取和全网站权限', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual(manifest.permissions.sort(),['clipboardWrite','contextMenus','storage']);
  assert.deepEqual(manifest.content_scripts[0].matches,['https://chatgpt.com/*','https://chat.openai.com/*']);
  const html = fs.readFileSync(path.join(dir,'popup.html'),'utf8');
  const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m=>m[1]);
  for (const filename of [manifest.action.default_popup,...Object.values(manifest.icons),...files])
    assert.ok(fs.existsSync(path.join(dir,filename)),filename);
  for (const id of Object.keys(F.defaults)) assert.ok(html.includes('id="' + id + '"'));
  const scope = vm.createContext({});
  for (const filename of [...manifest.content_scripts[0].js,manifest.background.service_worker,'popup.js']) {
    const script = new vm.Script(fs.readFileSync(path.join(dir,filename),'utf8'),{filename});
    if (!['menu.js','content.js','popup.js'].includes(filename)) script.runInContext(scope);
  }
  assert.match(scope.FCformat.convert(source,{mode:'rich'}).html,/<table /);
});
test('默认复制直接 writeText，只有可选模式请求 text/html', async () => {
  const results = [];
  const scope = vm.createContext({
    Blob, ClipboardItem:class {constructor(data) {this.formats=data;}},
    navigator:{clipboard:{writeText:str => results.push(str),write:items=>results.push(items[0].formats)}}
  });
  vm.runInContext(fs.readFileSync(path.join(dir,'format.js'),'utf8'),scope);
  await scope.FCformat.copy(F.convert(source));
  await scope.FCformat.copy(F.convert(source,{mode:'literal'}));
  assert.equal(results[0],F.convert(source).plain);
  assert.deepEqual(Object.keys(results[1]),['text/plain','text/html']);
  assert.match(await results[1]['text/html'].text(),/<pre><code>/);
});

test('截图所示标题、带公式的正文、表格之间各保留一次换行', () => {
  const text = '## 噪声插值与计数误差\n\n' + source;
  const r = F.convert(text);
  assert.equal(r.plain.split('\n').length, 6);
  assert.ok(!r.plain.includes('\n\n'));
  assert.deepEqual(marked.lexer(r.plain).map(t=>t.type), ['heading','paragraph','table']);
  assert.equal(F.convert(text,{tight:false}).plain.match(/\n\n/g).length,2);
  assert.equal(F.convert(text,{mode:'rich'}).html,F.convert(text,{mode:'rich',tight:false}).html);
});
test('紧凑粘贴不改变围栏内部空行、缩进代码和手写换行', () => {
  const code = '~~~python\nx=1\n\n\nprint(x)\n~~~';
  const data = '标题\n\n' + code + '\n\n尾行';
  assert.equal(F.convert(data).plain,'标题\n' + code + '\n尾行');
  assert.equal(F.convert('    before\n\n    after').plain,'    before\n\n    after');
  assert.equal(F.convert('甲  \n乙\r\n \t\r\n丙\r\n丁').plain,'甲  \n乙\r\n丙\r\n丁');
  assert.equal(F.convert('单段\n\n下一段\n\n末段').plain,'单段\n下一段\n末段');
  assert.equal(F.convert('段落\n\n第二段',{tight:false}).plain,'段落\n\n第二段');
});
test('两张相邻的表格、表格下方的说明仍然独立', () => {
  const table = '| a | b |\n| --- | --- |\n| A | 1 |';
  const result = F.convert('论文\n\n' + table + '\n\n' + table + '\n\n说明文字。');
  const tokens = marked.lexer(result.plain);
  assert.deepEqual(tokens.filter(t => t.type !== 'space').map(t=>t.type),['paragraph','table','table','paragraph']);
  assert.deepEqual(tokens.filter(t=>t.type==='table').map(t=>t.rows.length),[1,1]);
  assert.equal(tokens.at(-1).text, '说明文字。');
});
test('列表、引用和分隔线后仍有独立段落', () => {
  for (const item of ['- A\n- B','1. 第一步','> 引用']) {
    assert.equal(F.convert(item+'\n\n下一段').plain,item+'\n\n下一段');
  }
  assert.equal(F.convert('说明\n\n---\n\n结论').plain,'说明\n\n---\n结论');
});
