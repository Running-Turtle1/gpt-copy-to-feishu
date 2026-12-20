'use strict';

// 小型 DOM 替身，只覆盖测试所需的标签、类和属性选择器。无需浏览器或 npm。
const { test } = require('node:test');
const assert = require('node:assert/strict');
globalThis.Node = { ELEMENT_NODE: 1, TEXT_NODE: 3 };
require('../math.js');
require('../selection.js');

class ElementStub {
  constructor(tag, attrs, ...children) {
    this.nodeType = 1;
    this.tagName = this.nodeName = tag.toUpperCase();
    this.attrs = attrs;
    this.childNodes = children.map(c => {
      const node = typeof c === 'string'
        ? { nodeType: 3, nodeName: '#text', textContent: c, data: c, nodeValue: c, length: c.length } : c;
      node.parentNode = node.parentElement = this;
      return node;
    });
  }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0]; }
  get textContent() { return this.childNodes.map(c => c.textContent).join(''); }
  get rows() { return this.querySelectorAll('tr'); }
  get cells() { return this.children.filter(n => n.matches('td,th')); }
  get cellIndex() { return this.parentElement.cells.indexOf(this); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  hasAttribute(name) { return name in this.attrs; }
  matches(selectors) {
    return selectors.split(',').some(s => {
      const parts = /^([\w-]*)(?:\.([\w-]+))?(?:\[([\w-]+)(?:([*^$]?=)["']?([^"'\]]+)["']?)?\])?$/.exec(s.trim());
      if (!parts) return false;
      const [, tag, cls, attr, op, value] = parts;
      if (tag && this.tagName !== tag.toUpperCase()) return false;
      if (cls && !this.attrs.class?.split(/\s+/).includes(cls)) return false;
      if (!attr || !op) return !attr || this.hasAttribute(attr);
      const method = { '*=': 'includes', '^=': 'startsWith', '$=': 'endsWith' }[op];
      return method ? this.attrs[attr]?.[method](value) : this.attrs[attr] === value;
    });
  }
  closest(s) { return this.matches(s) ? this : this.parentElement?.closest(s) ?? null; }
  querySelectorAll(s) {
    return this.children.flatMap(c => [...(c.matches(s) ? [c] : []), ...c.querySelectorAll(s)]);
  }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  contains(n) { return !!n && (n === this || this.contains(n.parentNode)); }
}
const el = (tag, ...children) => new ElementStub(tag, {}, ...children);

// 以树序比较节点边界。即使在公式的可见字符内起选，也能找到其外层 KaTeX 节点。
function range(startContainer, startOffset, endContainer, endOffset) {
  let commonAncestorContainer = startContainer;
  if (startContainer !== endContainer) {
    commonAncestorContainer = startContainer.parentElement;
    while (!commonAncestorContainer.contains(endContainer)) commonAncestorContainer = commonAncestorContainer.parentElement;
  }
  const bounds = new Map();
  let cursor = 0;
  function walk(node) {
    const left = cursor++;
    node.childNodes?.forEach(walk);
    bounds.set(node, [left, cursor++]);
  }
  let root = commonAncestorContainer;
  while (root.parentNode) root = root.parentNode;
  walk(root);
  return {
    startContainer, startOffset, endContainer, endOffset, commonAncestorContainer,
    collapsed: startContainer === endContainer && startOffset === endOffset,
    intersectsNode(node) {
      const [left, right] = bounds.get(node);
      return left <= bounds.get(endContainer)[0] && right >= bounds.get(startContainer)[1];
    }
  };
}
const read = (root, selected) => globalThis.FCselection.extract(root, selected).markdown.trim();

test('只复制选中字符，不带前后段落和句子的其余部分', () => {
  const p = el('p', '开头精确选中结尾');
  const root = el('div', el('p', '上一段'), p, el('p', '下一段'));
  assert.equal(read(root, range(p.firstChild, 2, p.firstChild, 6)), '精确选中');
});

function formula() {
  const visible = new ElementStub('span', { class: 'katex-html', 'aria-hidden': 'true' }, 'x2');
  const annotation = new ElementStub('annotation', { encoding: 'application/x-tex' }, 'x^{2}');
  const mathml = el('math', el('semantics', el('mi', 'x'), annotation));
  return new ElementStub('span', { class: 'katex' }, mathml, visible);
}
test('只划到可见公式的一部分时，完整提取一次 TeX', () => {
  const eq = formula(), root = el('p', '左侧', eq, '右侧');
  const text = eq.querySelector('.katex-html').firstChild;
  const result = read(root, range(text, 0, text, 1));
  assert.equal(result.split('x^{2}').length, 2);
  assert.match(result, /\$\$|\\(?:\[|\()/);
  assert.doesNotMatch(result, /左侧|右侧|x2/);
});
test('跨节点选区裁掉两端文字，不复制隐藏的 MathML 和操作按钮', () => {
  const root = el('p', '忽略前半', formula(), el('button', '复制'), '后半忽略');
  const result = read(root, range(root.firstChild, 2, root.childNodes.at(-1), 2));
  assert.match(result, /^前半.*x\^\{2\}.*后半$/s);
  assert.doesNotMatch(result, /忽略|复制|x2/);
});
test('独立显示公式合回前后文，不加额外换行', () => {
  const display = new ElementStub('span', { class: 'katex-display' }, formula());
  const root = el('div', el('p', '损失为'), display, el('p', '，其中 x 是误差。'));
  assert.equal(globalThis.FCmath.normalize(read(root)), '损失为$$x^{2}$$，其中 x 是误差。');
});
test('起选点在 KaTeX 内部时从公式根节点提取', () => {
  const eq = formula(), text = eq.querySelector('.katex-html').firstChild;
  const selected = range(text, 0, text, 1);
  const root = globalThis.FCselection.rootFor(selected);
  assert.equal(read(root, selected), '$$x^{2}$$');
});
test('代码中原有的公式标记和缩进保留，剔除工具栏', () => {
  const code = el('code', 'if ok:\n    print("\\[x\\]")');
  const root = new ElementStub('div', { 'data-code-block': 'true' }, el('button', '复制代码'), el('pre', code));
  const result = read(root);
  assert.ok(result.includes(code.textContent));
  assert.doesNotMatch(result, /复制代码/);
});

function table() {
  const row = (tag, ...values) => el('tr', ...values.map(v => el(tag, v)));
  return el('table', el('thead', row('th', '方法', '精度')),
    el('tbody', row('td', '首行', '11%'), row('td', '中间', '22%'), row('td', '末行', '33%')));
}
test('整表保留标题和所有行，按管道分列', () => {
  const result = read(table());
  assert.match(result, /方法\s*\|\s*精度/);
  assert.match(result, /首行\s*\|\s*11%.*中间\s*\|\s*22%.*末行\s*\|\s*33%/s);
});
test('普通单元格内的管道符要转义，行内代码也不能拆列', () => {
  const root = el('table', el('tr', el('td', 'A|B'), el('td', el('code', 'x|y'))));
  assert.equal(read(root), '| A\\|B | ' + '\x60x\\|y\x60' + ' |\n| --- | --- |');
});
test('选区终点位于下一行起点时，不带入空行和后续单元格', () => {
  const root = table(), a = root.rows[1].cells[0], b = root.rows[2].cells[0];
  const selected = range(a.firstChild, 0, b.firstChild, 0);
  const result = read(globalThis.FCselection.rootFor(selected), selected);
  assert.equal(result, '| 首行 | 11% |\n| --- | --- |');
});
test('局部表格不带未选表头或其余数据', () => {
  const root = table(), [a, b] = root.rows[2].cells;
  const result = read(root, range(a.firstChild, 0, b.firstChild, 3));
  assert.match(result, /中间\s*\|\s*22%/);
  assert.doesNotMatch(result, /方法|精度|首行|末行|11%|33%/);
});
test('选中连续数据行时，首个选中行下方补 Markdown 表格分隔行', () => {
  const root = table(), a = root.rows[2].cells[0], b = root.rows[3].cells[1];
  const result = read(root, range(a.firstChild, 0, b.firstChild, 3));
  assert.match(result, /中间\s*\|\s*22%[ |]*\n[ |:-]*---[ |:-]*\n[ |]*末行\s*\|\s*33%/);
  assert.doesNotMatch(result, /方法|精度|首行|11%/);
});
test('单元格内只选一部分文字，不补表格', () => {
  const root = table(), text = root.rows[2].cells[1].firstChild;
  assert.equal(read(root, range(text, 0, text, 2)), '22');
});
test('列表保留项目边界', () => {
  const root = el('ul', el('li', '第一项'), el('li', '第二项'));
  assert.match(read(root), /^[-*+] 第一项\s*\n[-*+] 第二项$/);
});

test('可点击公式外层保留源码，跳过其他按钮', () => {
  const clickable = new ElementStub('span', {role:'button'},formula());
  assert.equal(read(el('p', '值为', clickable, el('button','复制'))),'值为$$x^{2}$$');
  const outer = new ElementStub('span', {role:'button','data-latex':'a=b'}, 'a=b');
  assert.equal(read(outer),'$$a=b$$');
});
test('表内公式中的绝对值和范数不会被识别为分列符', () => {
  const f = new ElementStub('span', {'data-math-source':'|x| + \\|y\\|'}, 'X');
  const src = read(el('table',el('tr',el('td','距离'),el('td', f))));
  assert.equal(src.split('\n')[0].split('|').length,4);
  assert.ok(src.includes('\\vert x\\vert '));
  assert.ok(src.includes('\\Vert y\\Vert'));
});

test('内容脚本联调，快捷键、默认不接管复制、开启自动、右键整条回答和公式', async () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
  const handlers = {}, writes = [];
  const eq = formula(), p = el('p', '不要复制前面。假设',eq,'成立。');
  const m = content => new ElementStub('section', {'data-message-author-role':'assistant'}, content);
  const article = new ElementStub('article', {'data-turn':'assistant'}, m(p),m(el('p','另一段内容。')));
  el('div',article,m(el('p','不能包含其他轮的文字')));
  const r = range(p.firstChild,7,p.childNodes.at(-1),3);
  r.startContainer.isConnected = p.isConnected = eq.isConnected = true;
  r.cloneRange = () => r;
  const sel = {rangeCount:1,isCollapsed:false,getRangeAt:()=>r};
  const ui = () => ({
    style:{}, append(){}, setAttribute(){}, attachShadow:ui, addEventListener(){}
  });
  const events = {addEventListener(k,f){handlers[k]=f;}};
  const scope = vm.createContext({
    window:{...events,getSelection:()=>sel},document:{...events,createElement:ui,documentElement:ui()},
    navigator:{platform:'MacIntel',clipboard:{writeText:t=>writes.push(t)}},
    chrome:{storage:{local:{get:async d=>d},onChanged:{addListener:f=>handlers.storage=f}},
      runtime:{onMessage:{addListener:f=>handlers.menu=f}}},
    setTimeout(){},clearTimeout(){}
  });
  for (const name of ['math.js','format.js','selection.js','content.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',name),'utf8'),scope);
  }
  await new Promise(resolve => setImmediate(resolve));
  const e = {target:p,isTrusted:true,code:'KeyC',altKey:true,shiftKey:true,
    stopImmediatePropagation(){},preventDefault(){},clipboardData:{
      clearData(){},setData:(k,v)=>{assert.equal(k,'text/plain');writes.push(v);}
    }};
  handlers.copy(e);
  assert.equal(writes.length,0);
  handlers.keydown(e);
  assert.equal(writes[0],'假设$$x^{2}$$成立。');
  handlers.storage({auto:{newValue:true}},'local');
  handlers.copy(e);
  assert.equal(writes[1],writes[0]);
  handlers.copy({...e,target:el('textarea')});
  assert.equal(writes.length,2);
  handlers.contextmenu(e);
  handlers.menu({fcAction:'answer'});
  assert.equal(writes[2],'不要复制前面。假设$$x^{2}$$成立。\n另一段内容。');
  handlers.contextmenu({...e,target:eq});
  handlers.menu({fcAction:'unit'});
  assert.equal(writes[3],'$$x^{2}$$');
});

test('同一段内的展示公式默认贴着正文，关掉行内模式后保留段落', () => {
  const display = new ElementStub('span',{class:'katex-display'},formula());
  const p = el('p','选择',display,'作为目标。');
  assert.equal(read(p),'选择$$x^{2}$$作为目标。');
  assert.equal(FCselection.extract(p,null,{inline:false}).markdown,'选择\n\n$$x^{2}$$\n\n作为目标。');
});
