(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const answer = $('answer');
  let last = null, selected = false;
  function show(range) {
    const root = range ? FCselection.rootFor(range) : answer;
    const data = FCselection.extract(root,range);
    if (!data.markdown.trim()) return;
    last = FCformat.convert(data.markdown);
    selected = Boolean(range);
    $('preview').textContent = last.plain;
    $('kind').textContent = selected ? '选区预览' : '全文预览';
    $('copy').textContent = selected ? '复制选区' : '复制全文';
    $('status').textContent = data.warnings.join('。');
  }
  document.addEventListener('selectionchange', () => {
    const s = window.getSelection();
    if (!s?.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0);
    if (answer.contains(r.commonAncestorContainer)) show(r);
  });
  $('all').onclick = () => { window.getSelection().removeAllRanges(); show(null); };
  const copy = async () => {
    if (!last) return;
    try { await FCformat.copy(last); $('status').textContent = '已复制，可以粘贴到飞书了'; }
    catch { $('status').textContent = '未能写入，请直接复制预览里的文字'; }
  };
  $('copy').onmousedown = e => e.preventDefault();
  $('copy').onclick = copy;
  window.addEventListener('keydown', e => {
    if (e.altKey && e.shiftKey && e.code === 'KeyC' && selected) { e.preventDefault(); copy(); }
  });
  show(null);
})();
