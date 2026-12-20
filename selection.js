// Read the original tree with range boundaries. cloneContents() alone drops
// the MathML source or <table> wrapper if a selection starts inside one.
(() => {
  'use strict';
  const MATH = '.katex-display,.katex,[data-math-source],[data-latex],[data-tex],[data-tex-source],mjx-container,math';
  const CODE = 'pre,[data-code-block="true"],[data-code-block-source],[data-markdown-copy="code-block"],[data-d-component="code-block"]';
  const SKIP = 'script,style,noscript,iframe,object,canvas,svg,button,input,select,textarea,nav,form,audio,video,[role="button"],[role="toolbar"],[hidden],[data-code-block-controls],[data-markdown-copy="exclude"],[data-fc-ui],.sr-only';
  const asElement = n => n?.nodeType === 1 ? n : n?.parentElement;
  const block = text => text.trim() ? '\n\n' + text.trim() + '\n\n' : '';
  const attr = (n, k) => n?.getAttribute(k) || '';
  function texOf(n) {
    let value = '';
    for (const name of ['data-math-source','data-latex','data-tex','data-tex-source']) {
      value = attr(n, name) || attr(n.querySelector('[' + name + ']'), name);
      if (value.trim()) break;
    }
    value = (value.trim() ||
      n.querySelector('annotation[encoding="application/x-tex"],annotation[encoding="application/tex"],annotation[encoding="TeX"],script[type="math/tex"]')?.textContent?.trim() ||
      attr(n, 'alttext').trim() || attr(n.querySelector('math[alttext]'), 'alttext').trim());
    for (const [a, b] of [['\\[','\\]'],['\\(','\\)'],['$$','$$'],['$','$']]) {
      if (value.startsWith(a) && value.endsWith(b) && value.length > a.length + b.length)
        return value.slice(a.length, -b.length).trim();
    }
    return value;
  }

  function rootFor(range) {
    let n = asElement(range.commonAncestorContainer);
    if (!n) return null;
    // Ascend to semantic containers only, never to the whole page by default.
    const nearest = n.closest(MATH);
    if (nearest) return nearest.closest('.katex-display,[data-math-source],[data-latex],.katex,mjx-container') || nearest;
    if (n.closest('pre,code,[data-code-block-source]')) return n.closest('pre,[data-code-block-source]') || n.closest('code');
    if (n.closest('td,th')) return n.closest('td,th');
    if (n.closest('table')) return n.closest('table');
    return n.closest('p,h1,h2,h3,h4,h5,h6,li,blockquote') || n;
  }

  // Keep pipe characters in formulas independent of the table delimiter.
  function tableTex(s) {
    return s.replace(/\\\||\|/g, m => m === '|' ? '\\vert ' : '\\Vert ');
  }
  function escapePipes(s) {
    return s.replace(/(\\*)\|/g, (m, slashes) => slashes.length % 2 ? m : slashes + '\\|');
  }
  function extract(root, range = null, {inline = true} = {}) {
    const notes = new Set();
    const kept = [];
    const empty = {markdown: '', warnings: []};
    if (!root || range?.collapsed) return empty;
    const hits = n => !range || range.intersectsNode(n);
    // Keep code opaque while normalizing blank lines between rendered blocks.
    const nonce = '\uF000FC' + Math.random().toString(36).slice(2) + ':';
    const key = new RegExp(nonce + '(\\d+)\uF001', 'g');
    const hold = s => nonce + (kept.push(s) - 1) + '\uF001';
    const expand = s => s.replace(key, (_, i) => kept[+i]);
    function selectedText(n) {
      const a = range?.startContainer === n ? range.startOffset : 0;
      const b = range?.endContainer === n ? range.endOffset : n.nodeValue.length;
      return n.nodeValue.slice(a,b);
    }
    const inside = (n, selector) => asElement(n)?.closest(selector);
    const oneCell = range && inside(range.startContainer,'td,th');
    const insideOneCell = oneCell && oneCell === inside(range.endContainer,'td,th');

    function raw(n) {
      if (!hits(n)) return '';
      if (n.nodeType === 3) return selectedText(n);
      if (n.nodeType !== 1 || n.matches(SKIP)) return '';
      if (n.tagName === 'BR') return '\n';
      const parts = [...n.childNodes].map(raw);
      if (n.children.length && [...n.children].every(c => c.matches('.cm-line,[data-line]'))) {
        return parts.filter((_,i) => n.childNodes[i].nodeType === 1 && hits(n.childNodes[i])).join('\n');
      }
      return parts.join('');
    }

    function code(n, inline) {
      let source = n;
      if (!inline) source = n.querySelector('pre code') || n.querySelector('code') || n.querySelector('pre,[data-code-block-source]') || n;
      const text = raw(source);
      if (!text) return '';
      const size = Math.max(inline ? 1 : 3, ...[...text.matchAll(/\x60+/g)].map(m => m[0].length + 1));
      const fence = '\x60'.repeat(size);
      if (inline) {
        const pad = /^\x60|\x60$/.test(text) ? ' ' : '';
        return hold(fence + pad + text + pad + fence);
      }
      const language = attr(n,'data-language') || attr(source,'data-language') ||
        (attr(source, 'class') + ' ' + attr(n, 'class')).match(/\blanguage-([\w+#.-]+)/)?.[1] || '';
      const safe = /^[\w+#.-]+$/.test(language) ? language : '';
      return block(hold(fence + safe + '\n' + text.replace(/\n$/, '') + '\n' + fence));
    }

    function table(n) {
      if (insideOneCell) return children(oneCell, false).trim();
      const rows = [];
      let min = Infinity, max = -1;
      for (const row of n.rows) {
        if (!hits(row)) continue;
        const cells = new Map();
        for (const c of row.cells) {
          if (!hits(c)) continue;
          const text = expand(children(c, true)).trim().replace(/\s*\n+\s*/g, '<br>');
          // Selection ending at the first character of the next row is common.
          if (range && !text && c.textContent.trim()) continue;
          const col = c.cellIndex;
          if (c.colSpan > 1 || c.rowSpan > 1) notes.add('合并单元格已按普通单元格导出');
          cells.set(col, escapePipes(text));
          min = Math.min(min, col);
          max = Math.max(max, col);
        }
        if (cells.size) rows.push(cells);
      }
      if (!rows.length) return '';
      const line = values => '| ' + values.join(' | ') + ' |';
      const width = max - min + 1;
      const out = rows.map(row => line(Array.from({length: width}, (_,i) => row.get(min+i) || '')));
      out.splice(1, 0, line(new Array(width).fill('---')));
      return block(hold(out.join('\n')));
    }
    function math(n, cell) {
      const tex = texOf(n);
      if (!tex) {
        notes.add('有公式未找到 LaTeX，已保留可读文字');
        const visible = n.querySelector('.katex-html') || n.querySelector('mrow') || n;
        return visible.textContent.trim();
      }
      const display = n.matches('.katex-display,[display="block"],[display="true"],[data-display="true"]');
      const formula = FCmath.wrap(cell ? tableTex(tex) : tex);
      if (cell || (inline && n.parentElement?.closest('p'))) return formula;
      return display ? block(formula) : formula;
    }
    function children(n, cell) {
      return [...n.childNodes].map(child => render(child, cell)).join('');
    }
    function item(n, cell) {
      const parent = n.parentElement;
      const ordered = parent?.tagName === 'OL';
      const index = ordered ? [...parent.children].filter(el => el.tagName === 'LI').indexOf(n) : 0;
      const start = Number(parent?.getAttribute('start') ?? 1);
      const lead = ordered ? (Number.isInteger(start) ? start + index : 1) + '. ' : '- ';
      const content = children(n,cell).trim().replace(/\n{2,}/g, '\n');
      if (!content) return '';
      return lead + content.replace(/\n/g, '\n' + ' '.repeat(lead.length)) + '\n';
    }
    function render(n, cell = false) {
      if (!hits(n)) return '';
      if (n.nodeType === 3) return selectedText(n).replace(/\u00a0/g, ' ');
      if (n.nodeType !== 1) return '';
      // ChatGPT sometimes makes a displayed equation itself clickable.
      if (n.matches(MATH)) return math(n,cell);
      if (n.matches('button,[role="button"]') && !n.matches('[data-markdown-copy="exclude"],[hidden]')) {
        const nested = n.querySelector(MATH);
        if (nested && hits(nested) && texOf(nested)) return math(nested,cell);
      }
      if (n.matches(SKIP)) return '';
      if (n.matches(CODE)) return code(n, false);
      if (n.tagName === 'CODE') return code(n, true);
      if (n.matches('[aria-hidden="true"],.katex-html,.katex-mathml,annotation')) return '';
      const tag = n.tagName;
      if (tag === 'TABLE') return table(n);
      if (tag === 'LI') return item(n,cell);
      if (tag === 'BR') return cell ? '<br>' : '\n';
      if (tag === 'HR') return block('---');
      if (tag === 'IMG') {
        notes.add('图片仅保留替代文字');
        return attr(n, 'alt') || '[图片]';
      }
      const value = children(n,cell);
      if (!value.trim()) return value;
      const fmt = delim => value.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_m,a,b,c) => a + delim + b + delim + c);
      if (n.matches('strong,b,[data-d-default-strong]')) return fmt('**');
      if (tag === 'EM' || tag === 'I') return fmt('*');
      if (tag === 'S' || tag === 'DEL') return fmt('~~');
      if (tag === 'A') {
        const url = attr(n,'href');
        return /^(?:https?:\/\/|mailto:)/i.test(url)
          ? '[' + value + '](' + url.replace(/[()\s|]/g, ch => '%' + ch.charCodeAt(0).toString(16)) + ')' : value;
      }
      if (/^H[1-6]$/.test(tag)) return block('#'.repeat(+tag[1]) + ' ' + value.trim());
      if (tag === 'BLOCKQUOTE') return block(value.trim().replace(/^/gm, '> '));
      if (tag === 'UL' || tag === 'OL') return block(value);
      if (tag === 'P' || tag === 'FIGCAPTION') return cell ? value.trim() + '\n' : block(value);
      if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE') {
        if (cell) return value;
        return block(value);
      }
      return value;
    }
    const markdown = expand(render(root).trim().replace(/\n(?:[ \t]*\n){2,}/g, '\n\n'));
    return {markdown, warnings: [...notes]};
  }
  globalThis.FCselection = Object.freeze({extract, rootFor, MATH, CODE, texOf});
})();
