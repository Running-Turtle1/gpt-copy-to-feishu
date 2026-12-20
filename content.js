(() => {
  'use strict';
  const S = FCselection, F = FCformat;
  const assistant = '[data-message-author-role="assistant"],[data-markdown-text-style="assistant-message"],[data-turn="assistant"],[class*="DilResponseRoot-"]';
  const prose = '.markdown,[class*="MarkdownRoot-"],[data-markdown-text-style="assistant-message"]';
  const match = assistant + ',' + prose;
  const excluded = 'textarea,input,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[data-fc-ui],[data-message-author-role="user"],[data-turn="user"]';
  const elem = n => n?.nodeType === 1 ? n : n?.parentElement;
  const permitted = el => el && !el.closest(excluded) && el.closest(match);
  let options = F.defaults, context = null;
  chrome.storage.local.get(F.defaults).then(v => { options = F.prefs(v); update(); }).catch(() => {});
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local') return;
    const data = {...options};
    for (const [k,d] of Object.entries(changes)) data[k] = d.newValue;
    options = F.prefs(data);
    update();
  });

  function selection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    if (!permitted(elem(range.startContainer)) || !permitted(elem(range.endContainer))) return null;
    if (!elem(range.commonAncestorContainer)?.closest(match)) return null;
    return range;
  }

  // Isolate UI from ChatGPT styles and selection. Never put copied text here.
  const host = document.createElement('div');
  host.setAttribute('data-fc-ui','');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483646;right:22px;bottom:72px;pointer-events:none;user-select:none';
  const shadow = host.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = [
    '*{box-sizing:border-box;font:500 13px/1.45 system-ui,-apple-system,"PingFang SC",sans-serif}',
    'button,output{background:#142e32;color:#fff;border-radius:12px;border:1px solid #ffffff30;box-shadow:0 3px 20px #071c3033;display:flex;align-items:center;gap:10px;padding:10px 14px}',
    'button{cursor:pointer;pointer-events:auto}button:hover{background:#125751}button:focus-visible{outline:3px solid #63d3b8}',
    'kbd{color:#96ecd7;letter-spacing:1px;font-size:12px}output{margin-bottom:8px;max-width:min(350px,85vw);white-space:pre-line}',
    '[hidden]{display:none!important}output.error{background:#8f351e}'
  ].join('');
  const button = document.createElement('button'), status = document.createElement('output');
  status.hidden = button.hidden = true;
  button.type = 'button';
  button.append('复制到飞书');
  const hint = document.createElement('kbd');
  hint.textContent = /Mac/.test(navigator.platform) ? '⌥⇧C' : 'Alt ⇧ C';
  button.append(hint);
  status.setAttribute('role','status');
  shadow.append(style,status,button);
  document.documentElement.append(host);
  let timer, dragging = false, hidden = false, frame = 0;
  function say(msg,error = false) {
    status.textContent = msg;
    status.hidden = false;
    status.className = error ? 'error' : '';
    clearTimeout(timer);
    timer = setTimeout(() => { status.hidden = true; }, error ? 4200 : 2600);
  }
  function update() {
    button.hidden = hidden || !options.float || dragging || !selection();
    button.title = '选区 · ' + F.labels[options.mode];
  }
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; update(); });
  }
  function replyParts(target) {
    // Tool-assisted turns can contain several separate assistant messages.
    // Keep their order, skip non-answer widgets, and never read a sibling turn.
    const turn = target.closest('[data-turn="assistant"],[data-testid^="conversation-turn-"]') ||
      target.closest('[data-content-search-turn-key],[data-turn-key],article');
    const omit = '[hidden],[aria-hidden="true"],[data-message-author-role="user"],[data-testid*="thinking"],[data-testid*="reasoning"],[data-markdown-copy="exclude"]';
    if (turn) {
      for (const selector of ['[data-message-author-role="assistant"]', prose]) {
        const parts = [...turn.querySelectorAll(selector)].filter(p => !p.closest(omit));
        const roots = parts.filter(p => !parts.some(q => q !== p && q.contains(p)));
        if (roots.length && roots.some(p => p.contains(target))) return roots;
      }
    }
    return [target.closest('[data-message-author-role="assistant"],[data-turn="assistant"]') || target.closest(match)];
  }
  function prepare(kind, ctx = null) {
    let range = null, root, parts;
    if (kind === 'selected') {
      range = ctx ? ctx.range : selection();
      if (!range || range.collapsed || !range.startContainer.isConnected) throw new Error('请先选中同一条回答中的内容');
      root = S.rootFor(range);
    } else {
      const target = ctx?.target;
      if (!target?.isConnected || !permitted(target)) throw new Error('请在 ChatGPT 回答正文里右键操作');
      if (kind === 'answer') parts = replyParts(target);
      if (kind === 'unit') {
        root = target.closest(S.MATH) || target.closest('table');
        if (!root) throw new Error('请在公式或表格内右键操作');
      }
    }
    const fragments = (parts || [root]).map(p => S.extract(p,range,options));
    const markdown = fragments.map(f => f.markdown).filter(Boolean).join('\n\n');
    const warnings = [...new Set(fragments.flatMap(f => f.warnings))];
    const result = F.convert(markdown,options);
    const label = {answer:'整条回答',unit:root?.matches('table') ? '整张表格' : '公式',selected:'选区'}[kind];
    const msg = '已复制' + label + ' · ' + F.labels[options.mode] +
      (warnings.length ? '\n' + warnings.join('。') : '');
    return {result,msg};
  }
  async function perform(action,ctx = null) {
    try {
      const {result,msg} = prepare(action,ctx);
      await F.copy(result);
      hidden = true;
      button.hidden = true;
      say(msg);
    } catch (err) { say(err.message || '未复制，请重新选择',true); }
  }
  button.addEventListener('mousedown', e => e.preventDefault());
  button.addEventListener('click', e => { if (e.isTrusted) perform('selected'); });
  document.addEventListener('pointerdown', e => {
    if (e.target === host || e.button !== 0) return;
    dragging = true; hidden = false; button.hidden = true;
  }, true);
  for (const type of ['pointerup','pointercancel']) document.addEventListener(type, () => {
    dragging = false; schedule();
  }, true);
  document.addEventListener('selectionchange', () => { hidden = false; schedule(); });
  window.addEventListener('keydown', e => {
    if (!e.isTrusted || e.isComposing || e.repeat) return;
    if (e.key === 'Escape') { hidden = true; status.hidden = true; button.hidden = true; return; }
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyC' &&
        !elem(e.target)?.closest(excluded) && selection()) {
      e.preventDefault(); e.stopImmediatePropagation(); perform('selected');
    }
  }, true);
  // The native copy path is opt-in and restricted to an explicit selection.
  window.addEventListener('copy', e => {
    if (!options.auto || !e.isTrusted || F.busy() || !e.clipboardData ||
        elem(e.target)?.closest(excluded) || !selection()) return;
    try {
      const {result,msg} = prepare('selected');
      F.setEvent(e,result);
      say(msg);
    } catch { say('未能转换，已交回浏览器复制',true); }
  }, true);
  window.addEventListener('contextmenu', e => {
    if (!e.isTrusted) return;
    context = {target:elem(e.target),range:selection()?.cloneRange() || null};
  }, true);
  chrome.runtime.onMessage.addListener(msg => {
    if (!['answer','selected','unit'].includes(msg?.fcAction)) return;
    const saved = context;
    context = null;
    perform(msg.fcAction,saved);
  });
})();
