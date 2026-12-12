const stage = document.getElementById('stage');
const font = '"Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif';
const config = {
  startOnLoad: false,
  securityLevel: 'strict',
  suppressErrorRendering: true,
  maxTextSize: 50000,
  htmlLabels: false,
  flowchart: {
    look: 'classic', theme: 'base', wrappingWidth: 304, minNodeWidth: 48,
    nodeSpacing: 24, rankSpacing: 34, padding: 12, diagramPadding: 8,
    curve: 'linear', subGraphTitleMargin: { top: 4, bottom: 8 }
  },
  theme: 'base',
  fontFamily: font,
  themeVariables: {
    fontFamily: font, fontSize: '15px', primaryColor: '#ffffff',
    primaryBorderColor: '#acbcce', primaryTextColor: '#21364b',
    lineColor: '#71879b', clusterBkg: '#f4f8fb', clusterBorder: '#bfcedc',
    edgeLabelBackground: '#ffffff', secondaryColor: '#eaf5f2', tertiaryColor: '#eef3fa'
  },
  themeCSS: `
    .node .nodeLabel p:has(br), .node div[style*="break-spaces"] .nodeLabel p { text-align:start; }
    .node .nodeLabel p:has(br)::first-line { font-weight:650; }
    .node .nodeLabel { word-break:normal; overflow-wrap:break-word; }
  `
};
mermaid.initialize(config);

// Use the parsed graph to distinguish inputs and outputs, including node IDs
// with underscores and custom edge IDs. Keep author-defined styles in control.
async function styleFlowchart(root, source) {
  if (/(?:theme(?:Variables|CSS)?|look)\s*["']?\s*:/i.test(source)) return;
  const { db } = await mermaid.mermaidAPI.getDiagramFromText(source);
  if (!db.getVertices || !db.getEdges || db.getClasses?.().has('default')) return;
  const vertices = db.getVertices();
  const incoming = new Set();
  const outgoing = new Set();
  for (const edge of db.getEdges()) {
    outgoing.add(edge.start);
    incoming.add(edge.end);
    if (edge.type !== 'arrow_point') {
      incoming.add(edge.start);
      outgoing.add(edge.end);
    }
  }
  const prefix = root.id + '-flowchart-';
  for (const node of root.querySelectorAll('g.node.default')) {
    const id = node.id.slice(prefix.length).replace(/-\d+$/, '');
    const vertex = vertices.get(id);
    const shape = node.querySelector(':scope > rect.basic.label-container');
    if (!vertex || !shape || vertex.styles?.length || vertex.classes?.length || shape.style.length) continue;
    if (node.getAttribute('data-look') !== 'classic') continue;
    if (!shape.hasAttribute('rx') || shape.getAttribute('rx') === '0') shape.setAttribute('rx', '6');
    if (!incoming.has(id) && outgoing.has(id)) {
      shape.style.fill = '#edf2fd';
      shape.style.stroke = '#94a9d2';
    } else if (incoming.has(id) && !outgoing.has(id)) {
      shape.style.fill = '#e9f5f0';
      shape.style.stroke = '#89b7a4';
    }
  }
}

let sequence = 0;
let queue = Promise.resolve();
async function draw(source) {
  try {
    // Other diagram families use their own native SVG label layouts.
    let isFlow = false;
    try { isFlow = /^flowchart(?:-|$)/.test(mermaid.detectType(source)); } catch {}
    mermaid.initialize({ ...config, htmlLabels: isFlow });
    const { svg } = await mermaid.render('gmm' + (++sequence), source, stage);
    // Mermaid HTML labels can include HTML entities and void tags. Let Chrome
    // parse those before serializing the SVG and its XHTML labels as XML.
    const doc = new DOMParser().parseFromString(svg, 'text/html');
    const root = doc.body.querySelector('svg');
    const box = root?.viewBox?.baseVal;
    if (!box || !Number.isFinite(box.width) || !Number.isFinite(box.height) ||
        box.width <= 0 || box.height <= 0) throw new Error('无法读取图表尺寸。');
    if (isFlow) {
      // Optional coloring must never hide a successfully rendered diagram.
      try { await styleFlowchart(root, source); } catch {}
    }
    root.setAttribute('width', Math.ceil(box.width));
    root.setAttribute('height', Math.ceil(box.height));
    root.style.removeProperty('max-width');
    const markup = new XMLSerializer().serializeToString(root);
    return {
      image: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup),
      type: root.getAttribute('aria-roledescription') || ''
    };
  } catch (error) {
    const detail = String(error?.message || error).slice(0, 600);
    return { error: detail };
  } finally {
    stage.replaceChildren();
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== 'gemini-mermaid:draw' || sender.tab || sender.id !== chrome.runtime.id) return;
  // Mermaid shares a render configuration and layout surface between calls.
  const result = queue.then(() => draw(message.source));
  queue = result.catch(() => {});
  result.then(reply, () => reply({ error: '本地绘图组件暂时不可用。' }));
  return true;
});
