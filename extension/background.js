let opening;

async function openRendererIfNeeded() {
  const url = 'renderer.html';
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(url)]
  });
  if (contexts.length) return;
  await chrome.offscreen.createDocument({
    url,
    reasons: ['DOM_PARSER'],
    justification: '在本机排版 Mermaid 并用 DOMParser 处理输出的 SVG。'
  });
}

function ensureRenderer() {
  opening ??= openRendererIfNeeded().finally(() => { opening = undefined; });
  return opening;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== 'gemini-mermaid:render' ||
      sender.id !== chrome.runtime.id || sender.origin !== 'https://gemini.google.com') return;
  if (typeof message.source !== 'string' || message.source.length > 50000) {
    reply({ error: '图表超出单次渲染上限（50,000 字符）。' });
    return;
  }
  ensureRenderer()
    .then(() => chrome.runtime.sendMessage({ type: 'gemini-mermaid:draw', source: message.source }))
    .then(reply, () => reply({ error: '本地绘图组件暂时不可用，请刷新页面重试。' }));
  return true;
});
