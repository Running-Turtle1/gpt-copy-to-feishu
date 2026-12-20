/* Standalone, dependency-free Markdown / LaTeX preprocessing. */
(() => {
  'use strict';

  const compact = tex => String(tex).split(/[\r\n]+/).map(s => s.trim()).filter(Boolean).join(' ');
  const wrap = tex => '$$' + compact(tex) + '$$';

  // Never let marker text from a previous copy become an equation in this one.
  function unusedPrefix(text) {
    for (let n = 0xe000; n <= 0xf8ff; n++) {
      const s = String.fromCharCode(n);
      if (!text.includes(s)) return s;
    }
    let s = '\ue000\ue002';
    while (text.includes(s)) s += '\ue002';
    return s;
  }

  function maskCode(input, prefix, save) {
    // Keep line separators outside the block markers. In particular a closing
    // fence has to remain a paragraph boundary after merging nearby math.
    const lines = input.split(/(\r\n?|\n)/);
    let fence = null;
    let indented = false;
    for (let i = 0; i < lines.length; i += 2) {
      const line = lines[i];
      const body = line.replace(/^[ \t]*(?:>[ \t]*)*/, '');
      if (fence) {
        if (fence.test(body)) fence = null;
      } else {
        const open = body.match(/^(?:(?:[-+*]|\d+[.)])[ \t]+)?(\x60{3,}|~{3,})(.*)$/);
        if (open && !(open[1][0] === '\x60' && open[2].includes('\x60'))) {
          fence = new RegExp('^' + open[1][0] + '{' + open[1].length + ',}[ \\t]*$');
        } else {
          indented = (indented || i === 0 || !lines[i - 2].trim()) && /^(?: {4}|\t)/.test(line);
          if (!indented) continue;
        }
      }
      lines[i] = save(line, 'B');
    }
    // Code spans close only on a backtick run of exactly the opening length.
    // Leave an unmatched backtick in a partial selection as literal prose.
    const raw = lines.join('');
    const ticks = [...raw.matchAll(/\x60+/g)];
    const next = new Map(), mates = [];
    for (let i = ticks.length - 1; i >= 0; i--) {
      const size = ticks[i][0].length;
      mates[i] = next.get(size);
      next.set(size, i);
    }
    let out = '', prev = 0;
    for (let i = 0; i < ticks.length; i++) {
      const start = ticks[i].index, j = mates[i];
      if (j === undefined) continue;
      let k = start;
      while (raw[k - 1] === '\\') k--;
      if ((start - k) % 2) continue;
      const end = ticks[j].index + ticks[j][0].length;
      const span = raw.slice(start, end);
      if (span.includes(prefix + 'B') || /\r?\n[ \t]*\r?\n/.test(span)) continue;
      out += raw.slice(prev, start) + save(span, 'C');
      prev = end;
      i = j;
    }
    return out + raw.slice(prev);
  }

  // A single $ is opt-in. Leave prices and shell variables alone by default,
  // and avoid matching the gap between two prices even when opted in.
  function plausibleSingle(s, start, end) {
    const value = s.slice(start + 1, end);
    if (/[\r\n]|^\s|\s$/.test(value) || /\d/.test(s[end + 1] || '')) return false;
    if (!/^\d/.test(value)) return true;
    return /[=\\+*/^_{<>()-]|^\d+(?:\.\d+)?[a-zA-Z]\b/.test(value);
  }

  // Quoted Markdown repeats its > prefix on each line. Remove only the
  // quotation depth of the opener, leaving any TeX greater-than signs intact.
  function dequote(text, start, body) {
    if (!/[\n\r]/.test(body)) return body;
    let begin = start;
    while (begin && text[begin - 1] !== '\n' && text[begin - 1] !== '\r') begin--;
    const quote = text.slice(begin, start).match(/^(?:[ \t]*>)+/)?.[0];
    if (!quote) return body;
    const depth = quote.match(/>/g).length;
    return body.replace(/[\r\n](?:[ \t]*>)+/g, fragment => {
      let pos = 0;
      for (let n = 0; n < depth; n++) {
        pos = fragment.indexOf('>', pos) + 1;
        if (!pos) return fragment;
      }
      return '\n' + fragment.slice(pos);
    });
  }

  function equations(text, prefix, formulas, single) {
    const pairs = new Map([['\\[', '\\]'], ['\\(', '\\)'], ['$$', '$$']]);
    if (single) pairs.set('$', '$');
    // Consume escaped backslashes and dollar signs in pairs. This keeps TeX
    // row spacing such as \\[4pt] from looking like a new display equation.
    const delimiters = new RegExp(prefix + '|' + /\\[\\$[\]()]|\${1,2}/.source, 'g');
    let output = '', cursor = 0, opening = null;
    for (const m of text.matchAll(delimiters)) {
      const mark = m[0], i = m.index;
      if (mark === prefix) {
        opening = null; // no candidate may straddle a piece of code
        continue;
      }
      if (opening && mark === pairs.get(opening.mark)) {
        const body = dequote(text, opening.i, text.slice(opening.i + opening.mark.length, i));
        if (body.trim() && (mark !== '$' || plausibleSingle(text, opening.i, i))) {
          const id = prefix + formulas.size + '\ue001';
          if (formulas.size && cursor === opening.i) output += ' ';
          output += text.slice(cursor, opening.i) + id;
          formulas.set(id, wrap(body));
          cursor = i + mark.length;
          opening = null;
          continue;
        }
        if (mark === '$$') { opening = null; continue; }
      }
      if (!pairs.has(mark)) continue;
      if (mark === '$' && ((opening && opening.mark !== '$') || /\s/.test(text[i + 1] || ''))) continue;
      opening = {mark, i};
    }
    return output + text.slice(cursor);
  }

  // Fold only breaks directly beside a formula. Structural Markdown and
  // unrelated paragraphs must survive a partial selection unchanged.
  function reflow(text, prefix) {
    const token = prefix + '\\d+\\ue001';
    const startsMath = new RegExp('^' + token);
    const endsMath = new RegExp(token + '$');
    const onlyMath = new RegExp('^(?:' + token + '[ \\t]*)+$');
    const structural = line => line.includes(prefix + 'B') || line.includes('|') ||
      /^(?:#{1,6}(?:\s|$)|>|(?:[-*+]|\d+[.)])(?:\s|$)|(?:[-_*][ \t]*){3,}$|=+$|<[/!a-zA-Z])/.test(line);
    const lines = text.split(/((?:\r\n?|\n)(?:[ \t]*(?:\r\n?|\n))*)/);
    for (let i = 1; i < lines.length; i += 2) {
      const left = lines[i - 1].trim(), right = lines[i + 1].trim();
      if (!left || !right || structural(right) || /(?: {2}|\\)$/.test(lines[i - 1])) continue;
      if (!endsMath.test(left) && !startsMath.test(right)) continue;

      const gap = lines[i].replace(/\r\n/g, '\n').split('\n').length - 1;
      if (gap > 2) continue;
      const intro = /(?:[:：=，,（(]|是|为|得|如下|定义|满足|表示)(?:\*\*)?$/.test(left);
      const listContinuation = /^(?:[-*+]|\d+[.)])\s/.test(left) && intro &&
        onlyMath.test(right) && /^[ \t]+/.test(lines[i + 1]);
      if (structural(left) && !listContinuation) continue;
      const continues = /^(?:[，。、；：！？,;:.!?)）】]|的|地|得|了|着|和|与|及|个|张|条|项|种|类|维|层|行|列|时|表示|对应|满足|分别|其中|where\b|and\b|is\b)/i.test(right);
      if (startsMath.test(right) && !intro && /[。！？.!?；;](?:\*\*)?$/.test(left)) continue;
      if (gap === 2 && !(startsMath.test(right) && (intro || onlyMath.test(right))) &&
          !(endsMath.test(left) && continues)) continue;
      if (gap === 1 && !(onlyMath.test(left) || onlyMath.test(right) || intro || continues)) continue;

      // Chinese punctuation stays snug. Adjacent equations need a separator:
      // otherwise their closing and opening delimiters would become $$$$.
      const noSpace = /[\u3400-\u9fff，。！？；：、（【“‘(=]$/u.test(left) ||
        /^[\u3400-\u9fff，。！？；：、）】”’,.;:!?%)]/u.test(right);
      lines[i - 1] = lines[i - 1].trimEnd();
      lines[i] = noSpace ? '' : ' ';
      lines[i + 1] = lines[i + 1].trimStart();
    }
    return lines.join('');
  }

  // Feishu turns Markdown's blank separators into editable empty paragraphs.
  // Compact the clipboard text after equation joining, while code is masked.
  // Keep a delimiter where a Markdown parser would absorb the following block.
  function compactGaps(text, prefix, code) {
    const parts = text.split(/((?:\r\n|\n|\r(?!\n))(?:[ \t]*(?:\r\n|\n|\r(?!\n)))+)/);
    const isHeading = line => /^ {0,3}#{1,6}(?:\s|$)/.test(line);
    const isItem = line => /^ {0,3}(?:[-*+]|\d+[.)])[ \t]+/.test(line);
    const isQuote = line => /^ {0,3}>/.test(line);
    const isIndented = line => /^(?: {4}|\t)/.test(code.get(line) || line);
    for (let i = 1; i < parts.length; i += 2) {
      const before = parts[i-1].split(/\r\n?|\n/);
      const left = before[before.length-1];
      const right = parts[i+1].split(/\r\n?|\n/, 1)[0];
      if (!left.trim() || !right.trim()) { parts[i] = ''; continue; }
      const eol = parts[i].match(/^\r\n?|\n/)[0];
      if (isIndented(left) || isIndented(right)) continue;
      const table = left.includes('|') && (left.trimStart().startsWith('|') ||
        before.some(row => row.includes('|') && /^[\s|:-]+$/.test(row) && row.includes('-')));
      const endList = before.some(isItem) && !isItem(right);
      const setext = /^ {0,3}(?:-+|=+)[ \t]*$/.test(right);
      const protectBoundary = !isHeading(right) && (table || endList || isQuote(left) ||
        (setext && !isHeading(left) && !left.startsWith(prefix + 'B')));
      parts[i] = protectBoundary ? eol + eol : eol;
    }
    return parts.join('');
  }

  function protect(input, {inline = true, single = false, tight = false} = {}) {
    const raw = String(input), prefix = unusedPrefix(raw);
    const formulas = new Map(), code = new Map();
    const masked = maskCode(raw, prefix, (source, kind) => {
      const key = prefix + kind + code.size + '\ue001';
      code.set(key, source);
      return key;
    });
    let text = equations(masked, prefix, formulas, single);
    if (inline && formulas.size) text = reflow(text, prefix);
    const codeKey = new RegExp(prefix + '[BC]\\d+\\ue001', 'g');
    const unmask = value => value.replace(codeKey, key => code.get(key) ?? key);
    const clipboard = tight ? compactGaps(text, prefix, code) : text;
    const original = unmask(text);
    return {text: original, clipboard: clipboard === text ? original : unmask(clipboard), formulas};
  }

  function normalize(source, options) {
    const {clipboard:text, formulas} = protect(source, options);
    if (!formulas.size) return text;
    const prefix = formulas.keys().next().value.slice(0, -2);
    return text.replace(new RegExp(prefix + '\\d+\\ue001', 'g'), key => formulas.get(key) ?? key);
  }

  globalThis.FCmath = Object.freeze({normalize, compact, wrap, protect});
})();
