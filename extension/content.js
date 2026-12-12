(() => {
  'use strict';
  const wrapper = 'code-block, .code-block, .code-block-container, [data-testid="code-block"]';
  const candidates = 'pre, code[data-test-id="code-content"], code.code-container';
  const excluded = 'user-query, user-query-content, rich-textarea, textarea, [role="textbox"], [data-message-author-role="user"]';
  const header = '.code-block-decoration, .code-block-header, [data-test-id="code-block-header"]';
  const hidden = 'data-gmm-source-hidden';
  const views = new Map();
  const pending = new Set();
  let scanTimer;

  const styles = new CSSStyleSheet();
  styles.replaceSync(`
    :host { all:initial; display:block; min-width:0; max-width:100%; margin:14px 0;
      font:14px/1.5 "Segoe UI","Microsoft YaHei UI",sans-serif; color:#23354b; color-scheme:light; }
    *, *::before, *::after { box-sizing:border-box; }
    [hidden] { display:none !important; }
    .card, dialog { background:#fff; border:1px solid #d6e0e6; border-radius:14px; overflow:hidden; }
    .bar { display:flex; align-items:center; flex-wrap:wrap; column-gap:6px; row-gap:4px;
      padding:7px 12px; background:#fff; border-bottom:1px solid #e1e8ed; }
    .name { display:inline-flex; align-items:center; gap:8px; margin-right:auto; font-weight:600; font-size:13px; }
    .name svg { box-sizing:content-box; padding:4px; border-radius:6px; background:#e8f3ef; color:#387463; }
    .tools { display:flex; align-items:center; gap:4px; }
    button { display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:30px;
      border:1px solid transparent; border-radius:7px; padding:3px 8px;
      background:transparent; color:#4c6073; font:inherit; font-size:12px; cursor:pointer; }
    button.primary { background:#edf3f8; color:#29475f; }
    button:hover { background:#e1ebf1; color:#203a4e; }
    button:disabled { opacity:.4; cursor:default; }
    button:focus-visible, .stage:focus-visible { outline:2px solid #387463; outline-offset:-2px; }
    .stage, .full { background-color:#fbfcfd; background-image:radial-gradient(#dbe3e9 .65px, transparent .8px);
      background-size:16px 16px; }
    .stage { overflow-x:auto; padding:clamp(14px,2vw,26px) clamp(8px,1.5vw,20px); }
    img { display:block; height:auto; margin:0 auto; }
    .stage img { max-width:100%; min-width:var(--reading-width,0px); }
    dialog { position:fixed; margin:auto; padding:0; width:min(1380px,96vw); height:min(90dvh,960px);
      max-width:96vw; max-height:94dvh; color:#23354b; box-shadow:0 16px 70px #13233833; }
    dialog[open] { display:flex; flex-direction:column; }
    dialog::backdrop { background:#172c405e; }
    .full { flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; }
    .sheet { display:grid; place-items:center; width:max-content; min-width:100%; min-height:100%; padding:16px; }
    .full img { max-width:none; }
    .zoom { display:inline-flex; align-items:center; border-right:1px solid #dce4e9; padding-right:6px; gap:2px; }
    .zoom button { font-size:16px; min-width:30px; }
    output { min-width:38px; text-align:center; font-size:12px; font-variant-numeric:tabular-nums; }
    @media (max-width:440px) { .bar { padding:6px 8px; } dialog .bar { gap:2px; } .zoom { padding-right:2px; } }
    details { padding:8px 14px; font-size:13px; }
    summary { cursor:pointer; } pre { white-space:pre-wrap; overflow-wrap:anywhere; font-size:12px; }
  `);

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    if (tag === 'button') node.type = 'button';
    return node;
  }

  function icon(path) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    for (const [key, value] of Object.entries({
      viewBox:'0 0 24 24', width:'15', height:'15', fill:'none', stroke:'currentColor',
      'stroke-width':'1.7', 'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true'
    })) svg.setAttribute(key, value);
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('d', path);
    svg.append(line);
    return svg;
  }

  function viewTitle() {
    const name = element('span', 'name');
    const label = element('span', '', 'Mermaid');
    name.append(icon('M3 9h5v6H3z M16 3h5v6h-5z M16 15h5v6h-5z M8 12h4 M12 6v12 M12 6h4 M12 18h4'), label);
    return { name, label };
  }

  function owner(node) {
    // The custom element also owns Gemini's native copy/download toolbar.
    const block = node.closest('code-block') || node.closest('[data-testid="code-block"]') ||
      node.closest('.code-block') || node.closest('.code-block-container');
    if (block) return block;
    let pre = node.closest('pre');
    while (pre?.parentElement?.closest('pre')) pre = pre.parentElement.closest('pre');
    return pre || node;
  }

  function readBlock(block) {
    if (block.closest(excluded) || (block.isContentEditable && !block.closest('model-response'))) return;
    const code = block.querySelector('.cm-content, code[data-test-id="code-content"], pre code, code.code-container') ||
      (block.matches('pre,code') ? block : block.querySelector('pre'));
    if (!code) return;
    const lines = code.querySelectorAll('.cm-line');
    let raw;
    if (lines.length) raw = Array.from(lines, line => line.textContent).join('\n');
    else if (code.querySelector('br, div')) raw = readWithBreaks(code);
    else raw = code.textContent;
    let source = raw.trim();
    const fence = source.match(/^`{3,}mermaid[^\S\n]*\r?\n([\s\S]*?)\r?\n`{3,}$/i);
    if (fence) source = fence[1].trim();
    if (!source) return;

    const label = block.querySelector(header);
    const meta = [code, code.closest('pre'), block].filter(Boolean);
    const languages = meta.flatMap(node => [
      node.getAttribute('data-language'), node.getAttribute('lang'),
      ...Array.from(node.classList, name => /^(?:language|lang)-(.+)$/i.exec(name)?.[1])
    ]).filter(Boolean);
    if (fence || languages.some(name => /^mermaid$/i.test(name)) ||
        (label && Array.from(label.querySelectorAll('span, [data-language]')).concat(label)
          .some(node => /^mermaid$/i.test(node.textContent.trim())))) return source;

    // A plain-text block sometimes has no language annotation. Match only a diagram declaration.
    const generic = /^(?:plaintext|text|plain text|code|代码|纯文本|文本|auto|unknown)$/i;
    const headerCopy = label?.cloneNode(true);
    headerCopy?.querySelectorAll('button, [role=button], mat-icon, svg').forEach(node => node.remove());
    const labelText = headerCopy?.textContent.trim();
    if (labelText && /^mermaid$/i.test(labelText)) return source;
    if ((labelText && !generic.test(labelText)) || languages.some(name => !generic.test(name))) return;
    const declaration = source.replace(/^---\s*\r?\n[\s\S]*?\r?\n---[^\S\n]*(?:\r?\n|$)/, '')
      .replace(/^\s*(?:%%[^\n]*(?:\n|$)\s*)*/, '');
    if (/^(?:(?:graph|flowchart)\s+(?:TB|TD|BT|LR|RL)\b|(?:sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|gantt|pie|journey|mindmap|timeline|gitGraph|quadrantChart|requirementDiagram|C4(?:Context|Container|Component|Dynamic|Deployment)|architecture-beta|xychart(?:-beta)?|sankey(?:-beta)?|block(?:-beta)?|packet(?:-beta)?|kanban|radar-beta|treemap-beta)\b)/.test(declaration)) return source;
  }

  function readWithBreaks(node) {
    let text = '';
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) text += child.nodeValue;
      else if (child.nodeName === 'BR') text += '\n';
      else if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.nodeName === 'DIV' && text && !text.endsWith('\n')) text += '\n';
        text += readWithBreaks(child);
      }
    }
    return text;
  }

  function makeView(block) {
    const host = element('gemini-mermaid-view');
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.adoptedStyleSheets = [styles];
    const card = element('section', 'card');
    card.setAttribute('aria-label', 'Mermaid 图表');
    const bar = element('div', 'bar');
    const title = viewTitle();
    const toggle = element('button');
    const toggleLabel = element('span', '', '查看源码');
    toggle.append(icon('M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16'), toggleLabel);
    const expand = element('button', 'primary', '放大');
    expand.prepend(icon('M14 4h6v6 M20 4l-6 6 M10 20H4v-6 M4 20l6-6'));
    const tools = element('div', 'tools');
    tools.append(toggle, expand);
    const stage = element('div', 'stage');
    const img = element('img');
    img.alt = 'Mermaid 图表';
    const details = element('details');
    const diagnostic = element('pre');
    details.append(element('summary', '', '暂时无法绘图，查看原因'), diagnostic);
    bar.append(title.name, tools);
    stage.append(img);
    card.append(bar, stage, details);

    const dialog = element('dialog');
    dialog.setAttribute('aria-label', 'Mermaid 图表大图');
    const dialogBar = element('div', 'bar');
    const dialogTitle = viewTitle();
    const zoom = element('div', 'zoom');
    const smaller = element('button', '', '−');
    const larger = element('button', '', '+');
    smaller.setAttribute('aria-label', '缩小图表');
    larger.setAttribute('aria-label', '放大图表');
    const percent = element('output');
    const fit = element('button', '', '适应窗口');
    const close = element('button', '', '关闭');
    const full = element('div', 'full');
    const sheet = element('div', 'sheet');
    const fullImg = img.cloneNode();
    zoom.append(smaller, percent, larger);
    dialogBar.append(dialogTitle.name, zoom, fit, close);
    sheet.append(fullImg);
    full.append(sheet);
    dialog.append(dialogBar, full);
    shadow.append(card, dialog);
    block.before(host);
    const view = { host, block, img, diagnostic, dialog, sourceMode:false, ready:false, source:null, timer:0, revision:0 };
    view.refresh = () => {
      const showing = view.ready && !view.sourceMode;
      block.toggleAttribute(hidden, showing);
      stage.hidden = !showing;
      toggle.hidden = !view.ready;
      expand.hidden = !showing;
      details.hidden = !diagnostic.textContent;
      toggleLabel.textContent = showing ? '查看源码' : '查看图表';
      host.hidden = !view.ready && !diagnostic.textContent;
      // Site styles may explicitly set display on all custom elements.
      host.style.display = host.hidden ? 'none' : 'block';
    };
    toggle.onclick = () => { view.sourceMode = !view.sourceMode; view.refresh(); };
    let scale = 1;
    let fitting = false;
    const fitScale = () => Math.min((full.clientWidth - 32) / img.naturalWidth,
      (full.clientHeight - 32) / img.naturalHeight, 3);
    function zoomTo(next, keepCenter = true) {
      const center = full.getBoundingClientRect();
      const before = fullImg.getBoundingClientRect();
      const x = (center.left + full.clientWidth / 2 - before.left) / before.width;
      const y = (center.top + full.clientHeight / 2 - before.top) / before.height;
      scale = Math.min(3, Math.max(Math.min(0.1, fitScale()), next));
      fullImg.style.width = Math.max(1, img.naturalWidth * scale) + 'px';
      percent.textContent = Math.round(scale * 100) + '%';
      smaller.disabled = scale <= Math.min(0.1, fitScale()) + 0.0001;
      larger.disabled = scale >= 3;
      if (keepCenter && before.width && before.height) {
        const after = fullImg.getBoundingClientRect();
        full.scrollBy(after.left + x * after.width - center.left - full.clientWidth / 2,
          after.top + y * after.height - center.top - full.clientHeight / 2);
      }
    }
    view.setType = type => {
      const names = { flowchart:'流程图', sequence:'时序图', class:'类图', state:'状态图',
        er:'实体关系图', gantt:'甘特图', pie:'饼图', mindmap:'思维导图', timeline:'时间线' };
      const text = names[type?.split('-')[0]?.replace(/Diagram$/i, '')] || 'Mermaid 图表';
      title.label.textContent = dialogTitle.label.textContent = img.alt = fullImg.alt = text;
      img.style.setProperty('--reading-width', Math.ceil(img.naturalWidth * 0.8) + 'px');
    };
    expand.onclick = () => {
      fullImg.src = img.src;
      dialog.showModal();
      fitting = false;
      zoomTo(Math.max(1, Math.min(1.5, fitScale())), false);
      full.scrollTo(0, 0);
    };
    smaller.onclick = () => { fitting = false; zoomTo(scale / 1.25); };
    larger.onclick = () => { fitting = false; zoomTo(scale * 1.25); };
    fit.onclick = () => { fitting = true; zoomTo(fitScale(), false); };
    const resize = new ResizeObserver(() => { if (dialog.open && fitting) zoomTo(fitScale(), false); });
    view.disconnect = () => resize.disconnect();
    dialog.addEventListener('close', () => resize.disconnect());
    dialog.addEventListener('toggle', () => { if (dialog.open) resize.observe(full); });
    close.onclick = () => dialog.close();
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    view.refresh();
    views.set(block, view);
    return view;
  }

  function removeView(block, view) {
    clearTimeout(view.timer);
    view.revision++;
    view.disconnect();
    block.removeAttribute(hidden);
    view.host.remove();
    views.delete(block);
  }

  function update(block) {
    let view = views.get(block);
    const source = block.isConnected && readBlock(block);
    if (!source) {
      if (view) removeView(block, view);
      return;
    }
    view ??= makeView(block);
    if (block.previousElementSibling !== view.host) block.before(view.host);
    if (view.source === source) return;
    view.source = source;
    const revision = ++view.revision;
    clearTimeout(view.timer);
    // Show the live source while Gemini is streaming or replacing a previous diagram.
    view.ready = false;
    view.diagnostic.textContent = '';
    if (view.dialog.open) view.dialog.close();
    view.refresh();
    view.timer = setTimeout(async () => {
      try {
        if (source.length > 50000) throw new Error('图表超出单次渲染上限（50,000 字符）。');
        const result = await chrome.runtime.sendMessage({ type: 'gemini-mermaid:render', source });
        if (view.revision !== revision || !block.isConnected) return;
        if (!result?.image) throw new Error(result?.error || '本地绘图组件暂时不可用。');
        view.img.src = result.image;
        await view.img.decode();
        if (view.revision !== revision || !block.isConnected) return;
        view.setType(result.type);
        view.ready = true;
      } catch (error) {
        if (view.revision !== revision || !block.isConnected) return;
        view.diagnostic.textContent = error?.message || String(error);
      }
      view.refresh();
    }, 650);
  }

  function collect(node) {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.matches(candidates)) pending.add(owner(node));
    for (const child of node.querySelectorAll(candidates)) pending.add(owner(child));
  }

  function flush() {
    scanTimer = undefined;
    for (const [block, view] of views) {
      if (!block.isConnected) removeView(block, view);
      else if (block.previousElementSibling !== view.host) pending.add(block);
    }
    for (const block of pending) update(block);
    pending.clear();
  }

  const observer = new MutationObserver(records => {
    let removed = false;
    for (const record of records) {
      const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      const near = target?.closest(candidates);
      if (near) pending.add(owner(near));
      else {
        const container = target?.closest(wrapper);
        if (container) {
          if (views.has(container)) pending.add(container);
          collect(container);
        }
      }
      for (const node of record.addedNodes) collect(node);
      if (record.removedNodes.length) removed = true;
    }
    if ((pending.size || (removed && views.size)) && scanTimer === undefined) scanTimer = setTimeout(flush, 80);
  });
  observer.observe(document.body, {
    childList:true, characterData:true, subtree:true, attributes:true,
    attributeFilter:['class', 'data-language', 'lang', 'data-test-id']
  });
  collect(document.body);
  flush();
})();
