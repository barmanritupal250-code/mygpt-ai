// Safe Markdown renderer with lightweight syntax highlighting & native Sanitizer API support

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(raw) {
  try {
    const u = new URL(raw, window.location.origin);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
    return '#';
  } catch {
    return '#';
  }
}

function highlightCode(escapedCode, lang) {
  let out = escapedCode;
  const isCode = /js|javascript|ts|typescript|py|python|java|go|rust|c|cpp|json|bash|sh|sql|html|css/i.test(lang || '');
  if (!isCode) return out;

  // Strings
  out = out.replace(/(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g, '<span class="tok-str">$1</span>');
  // Single-line comments
  out = out.replace(/(\/\/[^\n]*|#[^\n]*)/g, '<span class="tok-com">$1</span>');
  // Keywords
  out = out.replace(
    /\b(const|let|var|function|return|async|await|if|else|for|while|import|export|from|class|new|try|catch|def|elif|True|False|None|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|CREATE|TABLE)\b/g,
    '<span class="tok-kw">$1</span>'
  );
  // Numbers
  out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
  return out;
}

export function renderMarkdownToHtml(rawText) {
  const text = String(rawText ?? '');
  if (!text) return '';

  const codeBlocks = [];
  let working = text.replace(/```([\w+-]*)\n?([\s\S]*?)```/g, (_m, lang, code) => {
    const idx = codeBlocks.length;
    const cleanLang = escapeHtml((lang || 'code').trim());
    const escaped = escapeHtml(code.replace(/\n$/, ''));
    const highlighted = highlightCode(escaped, cleanLang);
    codeBlocks.push(
      `<div class="code-block"><div class="code-header"><span>${cleanLang}</span><button type="button" class="code-copy-btn" data-copy-code="${idx}">Copy</button></div><pre><code data-raw-code="${idx}">${highlighted}</code></pre></div>`
    );
    return `@@CODE_BLOCK_${idx}@@`;
  });

  // Escape remaining HTML strictly before inline markdown transforms
  working = escapeHtml(working);

  const lines = working.split('\n');
  const htmlParts = [];
  let inList = false;
  let listType = 'ul';

  const closeList = () => {
    if (inList) {
      htmlParts.push(`</${listType}>`);
      inList = false;
    }
  };

  const inlineFmt = (s) =>
    s
      .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
        const href = escapeHtml(safeUrl(url.replace(/&amp;/g, '&')));
        return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      });

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (/^@@CODE_BLOCK_(\d+)@@$/.test(line.trim())) {
      closeList();
      htmlParts.push(line.trim());
      continue;
    }
    if (/^###\s+/.test(line)) {
      closeList();
      htmlParts.push(`<h3>${inlineFmt(line.replace(/^###\s+/, ''))}</h3>`);
    } else if (/^##\s+/.test(line)) {
      closeList();
      htmlParts.push(`<h2>${inlineFmt(line.replace(/^##\s+/, ''))}</h2>`);
    } else if (/^#\s+/.test(line)) {
      closeList();
      htmlParts.push(`<h1>${inlineFmt(line.replace(/^#\s+/, ''))}</h1>`);
    } else if (/^&gt;\s?/.test(line)) {
      closeList();
      htmlParts.push(`<blockquote>${inlineFmt(line.replace(/^&gt;\s?/, ''))}</blockquote>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (!inList || listType !== 'ul') {
        closeList();
        listType = 'ul';
        inList = true;
        htmlParts.push('<ul>');
      }
      htmlParts.push(`<li>${inlineFmt(line.replace(/^[-*]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (!inList || listType !== 'ol') {
        closeList();
        listType = 'ol';
        inList = true;
        htmlParts.push('<ol>');
      }
      htmlParts.push(`<li>${inlineFmt(line.replace(/^\d+\.\s+/, ''))}</li>`);
    } else if (line.trim() === '') {
      closeList();
    } else {
      closeList();
      htmlParts.push(`<p>${inlineFmt(line)}</p>`);
    }
  }
  closeList();

  let finalHtml = htmlParts.join('\n');
  finalHtml = finalHtml.replace(/@@CODE_BLOCK_(\d+)@@/g, (_m, i) => codeBlocks[Number(i)] || '');
  return finalHtml;
}

export function setSafeMarkdown(el, rawText, appendCursor = false) {
  const html = renderMarkdownToHtml(rawText) + (appendCursor ? '<span class="streaming-cursor" aria-hidden="true"></span>' : '');
  // Use native Sanitizer API (setHTML) when available (Modern Web Guidance)
  // Fallback uses strictly pre-escaped HTML from renderMarkdownToHtml above.
  if (typeof el.setHTML === 'function') {
    el.setHTML(html, {
      sanitizer: {
        elements: [
          'p', 'br', 'strong', 'em', 'code', 'pre', 'div', 'span', 'button',
          'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'a',
        ],
        attributes: ['class', 'href', 'target', 'rel', 'type', 'data-copy-code', 'data-raw-code', 'aria-hidden'],
      },
    });
  } else {
    el.innerHTML = html;
  }
}
