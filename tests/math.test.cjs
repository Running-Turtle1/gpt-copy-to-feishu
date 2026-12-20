'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../math.js');
const { normalize, compact, wrap, protect } = globalThis.FCmath;
const raw = String.raw;

test('内联、块级、已有双美元公式统一输出', () => {
  assert.equal(normalize(raw`输入 \(x_i\) 和 \[ y_i \] 以及 $$ z_i $$。`),
    '输入 $$x_i$$ 和 $$y_i$$ 以及 $$z_i$$。');
  assert.equal(normalize('$$\r\n  x=1\r\n$$'), '$$x=1$$');
  assert.equal(wrap('  x_{i+1}  '), '$$x_{i+1}$$');
});

test('只合并物理换行，不删显式换行、命令分隔和 \\text 的空格', () => {
  const data = '\\begin{aligned}\n  x &= \\alpha\n y \\\\[3pt]\r\n  b &= \\text{a  b} \n\\end{aligned}';
  const result = '\\begin{aligned} x &= \\alpha y \\\\[3pt] b &= \\text{a  b} \\end{aligned}';
  assert.equal(compact(data), result);
  assert.equal(normalize('\\[\n' + data + '\n\\]'), '$$' + result + '$$');
});

test('科研长公式紧随引入语，不因长度或分式另起一行', () => {
  const tex = '\\Delta_{\\text{DMD}} =\n\\underbrace{s_{\\text{cond}}^{\\text{real}} - s_{\\text{cond}}^{\\text{fake}}}_{\\text{DM}}\n+ (\\alpha-1) \\frac{a_1}{b_2}';
  const src = '更新方向为：\n\n\\[\n' + tex + '\n\\]\n\n，其中的系数不变。';
  assert.equal(normalize(src), '更新方向为：$$' + tex.replaceAll('\n', ' ') + '$$，其中的系数不变。');
  assert.equal(normalize('给定\n\\[F(x)\\]\n的导数。'), '给定$$F(x)$$的导数。');
  assert.equal(normalize('The loss is\n\\[x\\]\nwhere x is fixed.'), 'The loss is $$x$$ where x is fixed.');
});

test('可保留公式前后换行和原始段落', () => {
  const src = '结果为\r\n\r\n\\[\n x + \n y\n\\]\r\n。';
  assert.equal(normalize(src, {inline:false}), '结果为\r\n\r\n$$x + y$$\r\n。');
  assert.equal(normalize('首段。\n\n\\[x\\]\n\n下一段。'), '首段。\n\n$$x$$\n\n下一段。');
  assert.equal(normalize('没有公式\n保持不变。\n\n第二段'), '没有公式\n保持不变。\n\n第二段');
  assert.equal(normalize('上文  \n\\[x\\]'), '上文  \n$$x$$');
});

test('公式相邻时插入分隔，重复转换不变', () => {
  const src = '\\(X\\)\\[Y\\]\n$$Z$$\n\n$$a$$$$b$$';
  const out = '$$X$$ $$Y$$ $$Z$$ $$a$$ $$b$$';
  assert.equal(normalize(src), out);
  assert.equal(normalize(out), out);
  assert.equal(normalize('$$$$'), '$$$$');
});

test('标准 Markdown 块和无外框线的表格边界均保留', () => {
  for (const row of ['# 标题', '---', '- 列表', '1. 列表', '> 引用', '| 参数 | 系数 |', '参数 | 系数']) {
    assert.equal(normalize(row + '\n\\[x\\]\n' + row), row + '\n$$x$$\n' + row);
  }
  const src = '| 指标 | 公式 |\n|---|---|\n| MAE | \\(\\frac{1}{N}\\sum_i |x_i-y_i|\\) |';
  const {text, formulas} = protect(src);
  assert.equal(text.split('\n')[2].split('|').length, 4);
  assert.deepEqual([...formulas.values()], ['$$\\frac{1}{N}\\sum_i |x_i-y_i|$$']);
  assert.equal(normalize('> 有\n> \\[\n> x\n> > y\n> \\]\n> 成立'), '> 有\n> $$x > y$$\n> 成立');
  assert.equal(normalize('> > $$\r\n> > a + b\r\n> > $$'), '> > $$a + b$$');
});

test('多种代码围栏原样返回，即使里面含有美元及 LaTeX', () => {
  for (const sample of [
    '~~~py\r\nprint("\\\\[x\\\\]")\r\n$$x  +\r\ny$$\r\n~~~',
    '\x60\x60\x60\x60md\n\x60\x60\x60\n\\[foo\\]\n\x60\x60\x60\x60',
    '> \x60\x60\x60tex\n> \\[x\\]\n> \x60\x60\x60',
    '    print("\\[a\\]")\n    \\(b\\)',
  ]) {
    assert.equal(normalize(sample + '\n\\[y\\]'), sample + '\n$$y$$');
  }
  const truncated = '\x60\x60\x60py\n\\[ignore\\]';
  assert.equal(normalize(truncated), truncated);
});

test('行内代码、含反引号的行内代码及跨行代码原样返回', () => {
  for (const span of ['\x60\\[x\\]\x60', '\x60\x60\\[x\\] \x60 y\x60\x60', '\x60$$x\n y$$\x60']) {
    assert.equal(normalize(span + ' 和 \\(y\\)'), span + ' 和 $$y$$');
  }
  assert.equal(normalize('\\[bad \x60code\x60 end\\]'), '\\[bad \x60code\x60 end\\]');
});

test('选区中半截公式、转义符号和空公式原样返回', () => {
  for (const sample of ['\\[x', 'x\\]', '$$a', '\\(y', '\\\\[literal\\\\]', '\\$x\\$', '\\[  \\]', '$$$$']) {
    assert.equal(normalize(sample, {single:true}), sample);
  }
  assert.equal(normalize('\\[bad \\[x\\]'), '\\[bad $$x$$');
  assert.equal(normalize('$$\\text{\\$5}$$'), '$$\\text{\\$5}$$');
});

test('单美元可选，价格与数学表达式可以共存', () => {
  const src = '定价 $10，另有 $20。$x_1$ 和 $2x$，加上 $2 + 5$。';
  assert.equal(normalize(src), src);
  assert.equal(normalize(src, {single:true}), '定价 $10，另有 $20。$$x_1$$ 和 $$2x$$，加上 $$2 + 5$$。');
  assert.equal(normalize('From $1.99 to $5, $9.00 and $29', {single:true}), 'From $1.99 to $5, $9.00 and $29');
});

test('占位符不覆盖已有字符，支持 10 条以上公式与替换特殊字符', () => {
  const existing = '\ue0000\ue001 / \ue000B0\ue001 ';
  const pieces = Array.from({length: 36}, (_, n) => '\\(' + n + '\\)');
  const src = existing + pieces.join(',');
  const {text, formulas} = protect(src);
  assert.equal(formulas.size, 36);
  assert.ok(text.startsWith(existing));
  assert.equal(normalize(src), existing + pieces.map((_, n) => '$$' + n + '$$').join(','));
  assert.equal(normalize('\x60$&$1\x60 $$x$$'), '\x60$&$1\x60 $$x$$');
});


test('只合并当前列表项内的公式，不吞掉下一项', () => {
  assert.equal(normalize('- 误差为\n  $$x$$\n  ，其中 y 是真值\n- 下一项'), '- 误差为$$x$$，其中 y 是真值\n- 下一项');
  assert.equal(normalize('1. 更新为\n   \\[a=b\\]\n2. 第二步'), '1. 更新为$$a=b$$\n2. 第二步');
});
