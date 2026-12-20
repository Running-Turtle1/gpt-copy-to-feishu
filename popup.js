(() => {
  'use strict';
  const F = FCformat;
  const $ = id => document.getElementById(id);
  const hasExtension = Boolean(globalThis.chrome?.storage?.local && chrome.runtime?.id);
  const fields = Object.keys(F.defaults);
  let options = {...F.defaults}, result = null, timer = 0;
  const notes = {
    md:'只复制纯文本，保留 | 列名 | 和 | --- |。若飞书自动排成表格，可改用「表格代码块」。',
    literal:'表格源码放入代码块，正文仍按富文本粘贴。表格里的公式保留为源码。',
    rich:'同时复制 HTML 和 Markdown。飞书会决定最终样式，表内公式可能显示为源码。'
  };
  function say(text, error = false) {
    clearTimeout(timer);
    $('status').textContent = text;
    $('status').className = error ? 'error' : '';
    if (text) timer = setTimeout(() => { $('status').textContent = ''; }, 3600);
  }
  function view(manual) {
    $('manual').hidden = !manual;
    $('settings').hidden = manual;
    $('settingsBtn').setAttribute('aria-pressed', String(!manual));
    $('manualBtn').setAttribute('aria-pressed', String(manual));
    if (manual) $('source').focus();
    say('');
  }
  function convert() {
    $('modeNote').textContent = notes[options.mode];
    result = null;
    $('counts').textContent = '';
    $('output').value = '';
    $('copy').disabled = true;
    if (!$('source').value.trim()) return;
    try {
      result = F.convert($('source').value, options);
      $('output').value = result.plain;
      $('counts').textContent = result.stats.formulas + ' 个公式 · ' + result.stats.tables + ' 张表';
      $('copy').disabled = false;
    } catch (e) { say(e.message, true); }
  }
  function draw() {
    for (const id of fields) $(id)[id === 'mode' ? 'value' : 'checked'] = options[id];
    convert();
  }
  for (const id of fields) $(id).addEventListener('change', async () => {
    options[id] = $(id)[id === 'mode' ? 'value' : 'checked'];
    draw();
    if (hasExtension) {
      try { await chrome.storage.local.set({[id]:options[id]}); say('设置已保存'); }
      catch { say('保存失败，请重新加载扩展',true); }
    }
  });
  $('manualBtn').onclick = () => view(true);
  $('settingsBtn').onclick = () => view(false);
  $('source').oninput = () => { say(''); convert(); };
  $('sample').onclick = () => {
    $('source').value = [
      '平均绝对误差为', '\\[', '\\mathrm{MAE} = \\frac{1}{N}', '\\sum_i |y_i-\\hat y_i|', '\\]',
      '，其中 \\(N\\) 是样本数。', '', '| 方法 | MAE |', '| --- | --- |', '| A | 1.25 |', '| B | 0.86 |'
    ].join('\n');
    convert();
  };
  $('clear').onclick = () => { $('source').value = ''; convert(); say(''); $('source').focus(); };
  $('copy').onclick = async () => {
    if (!result) return;
    try { await F.copy(result); say('已复制 · ' + F.labels[options.mode]); }
    catch (e) { $('output').select(); say('未能写入剪贴板，已选中纯文本预览，可手动复制',true); }
  };
  if (!/Mac/.test(navigator.platform)) {
    $('autoTitle').firstChild.nodeValue = '直接用 Ctrl+C 转换选区';
    $('hotkey').textContent = 'Alt Shift C';
  }
  draw();
  if (hasExtension) {
    chrome.storage.local.get(F.defaults).then(data => { options = F.prefs(data); draw(); })
      .catch(() => say('读取设置失败，暂用默认值',true));
  } else {
    document.body.classList.add('offline');
    document.querySelector('.localOnly').hidden = false;
    view(true);
  }
})();
