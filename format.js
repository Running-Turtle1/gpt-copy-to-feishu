// All public conversion paths use this module. The default payload is ONLY
// text/plain: Chromium must never include the original HTML table by accident.
(() => {
  'use strict';
  const defaults = Object.freeze({mode: 'md', tight: true, inline: true, single: false, float: true, auto: false});
  const labels = Object.freeze({md:'Markdown 源码', literal:'表格代码块', rich:'飞书表格'});
  function prefs(data = {}) {
    const result = {...defaults};
    for (const prop of ['tight','inline','single','float','auto'])
      if (typeof data[prop] === 'boolean') result[prop] = data[prop];
    if (Object.hasOwn(labels, data.mode)) result.mode = data.mode;
    return result;
  }
  const esc = t => String(t).replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  // Emit a small set of semantic tags only. Never put the input Markdown or
  // the page's own HTML through innerHTML. Block raw HTML and external media.
  function render(tokens, mode, restore, stats) {
    const rec = list => list.map(piece).join('');
    const encode = value => esc(restore(value || ''));
    const group = (tag, s) => '<' + tag + '>' + s + '</' + tag + '>';
    function table(t) {
      stats.tables++;
      if (mode === 'literal') return '<pre><code>' + encode(t.raw.trimEnd()) + '</code></pre>';
      const w = Math.max(48, Math.floor(720 / Math.max(1, t.header.length)));
      const columns = '<col width="' + w + '" style="width:' + w + 'px">';
      const row = (cells,tag) => '<tr>' + cells.map(cell => {
        const align = ['left','right','center'].includes(cell.align) ? cell.align : 'left';
        const css = 'border:1px solid #c9d0da;padding:6px 10px;text-align:' + align;
        return '<' + tag + ' style="' + css + '">' + rec(cell.tokens) + '</' + tag + '>';
      }).join('') + '</tr>';
      return '<table class="ace-table" width="720" style="border-collapse:collapse">' +
        group('colgroup', columns.repeat(t.header.length)) +
        group('thead', row(t.header,'th')) + group('tbody', t.rows.map(r => row(r,'td')).join('')) + '</table>';
    }
    function piece(t) {
      switch (t.type) {
        case 'space': return '';
        case 'br': return '<br>';
        case 'hr': return '<hr>';
        case 'heading': return group('h' + (t.depth >= 1 && t.depth <= 6 ? t.depth : 3), rec(t.tokens));
        case 'paragraph': return group('p', rec(t.tokens));
        case 'strong': case 'em': case 'del': case 'blockquote': return group(t.type, rec(t.tokens));
        case 'codespan': return group('code', esc(t.text));
        case 'code': return group('pre', group('code', esc(t.text)));
        case 'list': {
          const tag = t.ordered ? 'ol' : 'ul';
          const start = t.ordered && Number.isInteger(t.start) ? ' start="' + t.start + '"' : '';
          return '<' + tag + start + '>' + rec(t.items) + '</' + tag + '>';
        }
        case 'list_item': return group('li', rec(t.tokens));
        case 'checkbox': return t.checked ? '☑ ' : '☐ ';
        case 'link': {
          const name = rec(t.tokens);
          return /^(?:https?:\/\/|mailto:)/i.test(t.href)
            ? '<a href="' + encode(t.href) + '">' + name + '</a>' : name;
        }
        case 'image': return encode(t.text || '[图片]');
        case 'table': return table(t);
        case 'html': return /^<br\s*\/?>$/i.test(t.raw) ? '<br>' : encode(t.raw);
        case 'text': return t.tokens ? rec(t.tokens) : encode(t.text).replace(/\r?\n/g,'<br>');
        default: return encode(t.text || t.raw);
      }
    }
    return rec(tokens);
  }
  function convert(source, settings = {}) {
    const options = prefs(settings);
    if (!source || !source.trim()) throw new Error('没有可以复制的文字');
    if (source.length > 2000000) throw new Error('内容过长，请分段复制');
    const {text, clipboard, formulas} = FCmath.protect(source.replace(/^[\r\n]+|[\r\n]+$/g,''), options);
    const first = formulas.keys().next().value;
    const re = first && new RegExp(first.slice(0,-2) + '\\d+\\ue001', 'g');
    const restore = s => re ? s.replace(re, key => formulas.get(key) ?? key) : s;
    // Rich text uses the original block boundaries, even when copying compact Markdown.
    const plain = restore(clipboard);
    const stats = {formulas: formulas.size, tables: 0};
    let html = '';
    if (options.mode === 'md') {
      stats.tables = text.split(/\r?\n/).filter(line => {
        if (!line.includes('|') || !line.includes('-')) return false;
        return line.trim().replace(/^\||\|$/g,'').split('|').every(s => /^:?-+:?$/.test(s.trim()));
      }).length;
    } else {
      const tokens = marked.lexer(text, {gfm:true});
      const body = render(tokens, options.mode, restore, stats);
      if (body && (options.mode === 'rich' || stats.tables)) html = '<div>' + body + '</div>';
    }
    return {plain, html, stats, mode: options.mode};
  }

  function setEvent(event, result) {
    if (!event.clipboardData) throw new Error('浏览器未提供剪贴板');
    event.clipboardData.clearData();
    event.clipboardData.setData('text/plain', result.plain);
    if (result.html) event.clipboardData.setData('text/html', result.html);
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  let writing = false;
  async function copy(result) {
    try {
      if (result.html && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        const payload = {};
        for (const [type, data] of [['text/plain',result.plain], ['text/html',result.html]]) {
          payload[type] = new Blob([data], {type});
        }
        await navigator.clipboard.write([new ClipboardItem(payload)]);
        return;
      }
      if (!result.html && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(result.plain);
        return;
      }
    } catch {
      // Some extension contexts have a clipboard object but do not allow writes.
    }
    let done = false;
    const handle = e => {
      setEvent(e, result);
      done = true;
    };
    writing = true;
    window.addEventListener('copy', handle, true);
    try {
      if (!document.execCommand('copy') || !done) throw new Error('复制失败，请保持页面在前台后重试');
    } finally {
      window.removeEventListener('copy', handle, true);
      writing = false;
    }
  }
  globalThis.FCformat = Object.freeze({defaults, labels, prefs, convert, copy, setEvent, busy: () => writing});
})();
