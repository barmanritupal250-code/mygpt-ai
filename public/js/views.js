// Modular renderers for all MYGPT AI views:
// Home, Chat, Image Studio, Documents, AI Memories, History/Archive, Profile, Settings, Models, Admin Dashboard

import { escapeHtml, setSafeMarkdown } from './markdown.js';
import { t } from './i18n.js';
import { formatDate, formatBytes, toast, confirmDialog, promptDialog, applyTheme, applyAccent, openModal } from './ui.js';
import { apiRequest } from './api.js';
import { listVoices, speakText, pauseOrResumeSpeaking, stopSpeaking } from './voice.js';
import { changeUserPassword, resendVerification, updateFirebaseDisplayName, signOutUser } from './auth.js';

export function renderHomeView(container, ctx) {
  const { state, actions } = ctx;
  const lang = state.settings?.language || 'en';
  const name = state.user?.name?.split(' ')[0] || 'there';
  const recent = (state.conversations || []).slice(0, 4);

  const quickActions = [
    { icon: '✍️', label: t('qa_write', lang), prompt: 'Write a compelling professional email proposing a new project idea.' },
    { icon: '🎓', label: t('qa_learn', lang), prompt: 'Teach me how neural networks learn in simple terms with an everyday analogy.' },
    { icon: '💻', label: t('qa_code', lang), prompt: 'Write a clean, secure REST API endpoint in Node.js Express with input validation.' },
    { icon: '🖼️', label: t('qa_image', lang), action: () => document.getElementById('input-image-file')?.click() },
    { icon: '📄', label: t('qa_doc', lang), action: () => actions.navigate('documents') },
    { icon: '💡', label: t('qa_brainstorm', lang), prompt: 'Brainstorm 7 practical AI startup ideas tailored for students and small businesses in India.' },
  ];

  const configWarn = !state.config?.status?.geminiConfigured
    ? `<div class="banner warning"><span>⚠️</span><div><strong>AI API Key Needed:</strong> Add <code>GEMINI_API_KEY</code> to your backend <code>.env</code> file to enable live streaming chat, image generation, vision, and document AI.</div></div>`
    : '';

  container.innerHTML = `
    ${configWarn}
    <div class="home-hero">
      <div class="home-greeting">✦ ${escapeHtml(t('hi', lang))}, ${escapeHtml(name)}</div>
      <h1>${escapeHtml(t('how_can_help', lang))}</h1>
      <div class="quick-chips" id="home-quick-chips">
        ${quickActions
          .map(
            (q, i) => `
          <button type="button" class="quick-chip" data-qa="${i}">
            <span class="chip-icon">${q.icon}</span>
            <span>${escapeHtml(q.label)}</span>
          </button>`
          )
          .join('')}
      </div>
    </div>

    <div class="section-heading">
      <h2>${escapeHtml(t('popular_topics', lang))}</h2>
    </div>
    <div class="topics-grid">
      <button type="button" class="topic-card" data-topic-nav="images">
        <div class="topic-icon-badge badge-purple">🎨</div>
        <div>
          <h3>Image Studio</h3>
          <p>Generate artwork, choose styles & aspect ratios, download and save history.</p>
        </div>
      </button>
      <button type="button" class="topic-card" data-topic-nav="documents">
        <div class="topic-icon-badge badge-blue">📄</div>
        <div>
          <h3>Document Assistant</h3>
          <p>Upload PDF, TXT, or DOCX to summarize, extract notes, and ask questions.</p>
        </div>
      </button>
      <button type="button" class="topic-card" data-topic-voice="1">
        <div class="topic-icon-badge badge-pink">🎙️</div>
        <div>
          <h3>Voice Assistant</h3>
          <p>Speak hands-free in English, Hindi, or Assamese with live audio replies.</p>
        </div>
      </button>
      <button type="button" class="topic-card" data-topic-search="1">
        <div class="topic-icon-badge badge-emerald">🌐</div>
        <div>
          <h3>Live Web Search</h3>
          <p>Ask about current events with verified sources and clear citations.</p>
        </div>
      </button>
    </div>

    ${
      recent.length
        ? `
    <div class="section-heading">
      <h2>${escapeHtml(t('recent_activity', lang))}</h2>
      <button type="button" id="home-see-more">${escapeHtml(t('see_more', lang))}</button>
    </div>
    <div class="recent-grid">
      ${recent
        .map(
          (c) => `
        <button type="button" class="recent-pill" data-open-conv="${escapeHtml(c.conversationId)}">
          <span>💬 ${escapeHtml(c.title || 'New Chat')}</span>
        </button>`
        )
        .join('')}
    </div>`
        : ''
    }
  `;

  container.querySelectorAll('[data-qa]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qa = quickActions[Number(btn.dataset.qa)];
      if (qa.action) qa.action();
      else if (qa.prompt) actions.sendPrompt(qa.prompt);
    });
  });

  container.querySelectorAll('[data-topic-nav]').forEach((b) =>
    b.addEventListener('click', () => actions.navigate(b.dataset.topicNav))
  );
  container.querySelector('[data-topic-voice]')?.addEventListener('click', () => actions.openVoiceMode());
  container.querySelector('[data-topic-search]')?.addEventListener('click', () => {
    actions.setWebSearch(true);
    actions.navigate('chat');
    document.getElementById('chat-input')?.focus();
  });
  container.querySelector('#home-see-more')?.addEventListener('click', () => actions.navigate('history'));
  container.querySelectorAll('[data-open-conv]').forEach((b) =>
    b.addEventListener('click', () => actions.openConversation(b.dataset.openConv))
  );
}

export function renderChatView(container, ctx) {
  const { state, actions } = ctx;
  const conv = state.activeConversation;
  const personalities = state.config?.personalities || [];
  const activePersonality = state.activePersonality || state.settings?.aiPreferences?.defaultPersonality || 'normal';

  container.innerHTML = `
    <div class="chat-toolbar">
      <div class="chat-toolbar-group">
        <strong style="font-size:0.95rem;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          ${escapeHtml(conv?.title || 'New Chat')}
        </strong>
        <select id="chat-personality-select" class="select" style="width:auto;padding:5px 10px;font-size:0.8rem;border-radius:999px;" aria-label="Assistant personality">
          ${personalities
            .map(
              (p) => `<option value="${escapeHtml(p.id)}" ${p.id === activePersonality ? 'selected' : ''}>${escapeHtml(p.name)}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="chat-toolbar-group">
        ${
          conv
            ? `
          <button type="button" id="chat-rename-btn" class="chip-toggle" title="Rename conversation">✏️ Rename</button>
          <button type="button" id="chat-archive-btn" class="chip-toggle" title="Archive conversation">📦 Archive</button>
          <button type="button" id="chat-delete-btn" class="chip-toggle" title="Delete conversation">🗑️</button>
        `
            : ''
        }
      </div>
    </div>
    <div id="chat-stream" class="chat-stream" aria-live="polite"></div>
  `;

  container.querySelector('#chat-personality-select')?.addEventListener('change', (e) => {
    state.activePersonality = e.target.value;
    if (conv) {
      apiRequest(`/api/conversations/${conv.conversationId}`, {
        method: 'PATCH',
        body: { personality: e.target.value },
      }).catch(() => {});
    }
    toast(`Switched personality to ${e.target.selectedOptions[0]?.textContent}`, 'info', 2000);
  });

  container.querySelector('#chat-rename-btn')?.addEventListener('click', async () => {
    const next = await promptDialog({
      title: 'Rename Conversation',
      label: 'New Title',
      defaultValue: conv.title,
    });
    if (next) actions.renameConversation(conv.conversationId, next);
  });

  container.querySelector('#chat-archive-btn')?.addEventListener('click', () => {
    actions.archiveConversation(conv.conversationId, !conv.archived);
  });

  container.querySelector('#chat-delete-btn')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Delete Conversation?',
      message: 'This conversation and all its messages will be permanently deleted.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (ok) actions.deleteConversation(conv.conversationId);
  });

  const streamEl = container.querySelector('#chat-stream');
  if (!state.messages.length) {
    streamEl.innerHTML = `
      <div style="text-align:center;padding:48px 12px;color:var(--text-muted);">
        <img src="/assets/logo.svg" alt="" style="width:56px;height:56px;margin-bottom:12px;opacity:0.9;">
        <p style="margin:0;font-size:1rem;color:var(--text-primary);font-weight:600;">Start a conversation</p>
        <p style="margin:6px 0 0;font-size:0.86rem;">Type below, attach an image or document, enable web search, or tap the mic.</p>
      </div>
    `;
    return;
  }

  state.messages.forEach((m) => appendMessageBubble(streamEl, m, ctx));
  scrollChatToBottom();
}

export function appendMessageBubble(streamEl, msg, ctx, { streaming = false } = {}) {
  const { state, actions } = ctx;
  const row = document.createElement('div');
  row.className = `msg-row ${msg.role}`;
  if (msg.messageId) row.dataset.msgId = msg.messageId;

  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar';
  if (msg.role === 'user') {
    if (state.user?.profilePicture) {
      const img = document.createElement('img');
      img.src = state.user.profilePicture;
      img.alt = '';
      avatar.appendChild(img);
    } else {
      avatar.style.background = 'var(--accent-gradient)';
      avatar.style.color = '#fff';
      avatar.style.fontWeight = '700';
      avatar.textContent = (state.user?.name || 'U')[0].toUpperCase();
    }
  } else {
    const img = document.createElement('img');
    img.src = '/assets/logo.svg';
    img.alt = 'MYGPT AI';
    avatar.appendChild(img);
  }

  const body = document.createElement('div');
  body.className = 'msg-body';

  if (msg.attachments?.length) {
    const attWrap = document.createElement('div');
    attWrap.className = 'msg-attachments';
    msg.attachments.forEach((a) => {
      const chip = document.createElement('span');
      chip.className = 'att-badge';
      chip.textContent = `${a.kind === 'image' ? '🖼️' : '📄'} ${a.name || 'file'}`;
      attWrap.appendChild(chip);
    });
    body.appendChild(attWrap);
  }

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  if (msg.role === 'user') {
    bubble.textContent = msg.content || '';
  } else {
    setSafeMarkdown(bubble, msg.content || '', streaming);
    wireCodeCopyButtons(bubble, msg.content || '');
  }
  body.appendChild(bubble);

  if (msg.citations?.length) {
    const citBox = createCitationsBox(msg.citations);
    body.appendChild(citBox);
  } else if (msg.webSearchUsed && !streaming) {
    const note = document.createElement('div');
    note.style.cssText = 'font-size:0.74rem;color:var(--text-muted);padding:0 4px;';
    note.textContent = 'ℹ️ Answered with web search grounding enabled.';
    body.appendChild(note);
  }

  const actionsBar = document.createElement('div');
  actionsBar.className = 'msg-actions';

  if (msg.role === 'user' && msg.messageId) {
    const editBtn = makeActionBtn('✏️ Edit', () => actions.editAndResend(msg));
    const copyBtn = makeActionBtn('📋 Copy', () => copyToClipboard(msg.content));
    actionsBar.append(editBtn, copyBtn);
  } else if (msg.role === 'assistant' && !streaming) {
    actionsBar.append(
      makeActionBtn('📋 Copy', () => copyToClipboard(msg.content)),
      makeActionBtn('🔊 Speak', () => speakText(msg.content, state.settings?.voiceSettings || {})),
      makeActionBtn('⏸️', () => pauseOrResumeSpeaking(), 'Pause/Resume voice'),
      makeActionBtn('⏹️', () => stopSpeaking(), 'Stop voice'),
      makeActionBtn('🔄 Regenerate', () => actions.regenerateFromMessage(msg)),
      makeActionBtn('↗ Share', () => shareText(msg.content))
    );
  }

  if (msg.error) {
    const retryBtn = makeActionBtn('🔁 Retry', () => actions.retryLastMessage());
    retryBtn.style.color = '#f87171';
    actionsBar.append(retryBtn);
  }

  if (actionsBar.childElementCount) body.appendChild(actionsBar);
  row.append(avatar, body);
  streamEl.appendChild(row);
  return { row, bubble, body };
}

export function createCitationsBox(citations = []) {
  const box = document.createElement('div');
  box.className = 'citations-box';
  const lbl = document.createElement('div');
  lbl.className = 'citations-label';
  lbl.textContent = 'Verified Web Search Sources';
  const list = document.createElement('div');
  list.className = 'citations-list';
  citations.slice(0, 12).forEach((c) => {
    try {
      const u = new URL(c.url);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return;
      const a = document.createElement('a');
      a.className = 'citation-chip';
      a.href = u.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = `↗ ${c.title || u.hostname}`;
      list.appendChild(a);
    } catch {}
  });
  box.append(lbl, list);
  return box;
}

export function wireCodeCopyButtons(container, rawText) {
  const matches = [...String(rawText).matchAll(/```[\w+-]*\n?([\s\S]*?)```/g)].map((m) => m[1].replace(/\n$/, ''));
  container.querySelectorAll('[data-copy-code]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.copyCode);
      copyToClipboard(matches[idx] || '');
      btn.textContent = 'Copied!';
      setTimeout(() => (btn.textContent = 'Copy'), 1500);
    });
  });
}

function makeActionBtn(label, onClick, title = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'msg-action-btn';
  b.textContent = label;
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

function copyToClipboard(text) {
  navigator.clipboard?.writeText(String(text || '')).then(
    () => toast('Copied to clipboard', 'success', 1800),
    () => toast('Could not copy text', 'error')
  );
}

async function shareText(text) {
  if (navigator.share) {
    try {
      await navigator.share({ title: 'MYGPT AI Response', text: String(text || '') });
      return;
    } catch {}
  }
  copyToClipboard(text);
}

export function scrollChatToBottom() {
  const vc = document.getElementById('view-container');
  if (vc) vc.scrollTop = vc.scrollHeight;
}

// ============================================================
// IMAGE STUDIO
// ============================================================
export async function renderImagesView(container, ctx) {
  const { state } = ctx;
  const styles = state.config?.imageStyles || [];
  const ratios = state.config?.aspectRatios || ['1:1', '16:9', '9:16', '4:3', '3:4'];
  const imgModels = (state.config?.models || []).filter((m) => m.type === 'image');
  const configured = state.config?.status?.geminiConfigured;

  container.innerHTML = `
    <div class="page-header">
      <h1>🎨 AI Image Studio</h1>
      <p>Create high-quality images using real Gemini Nano Banana image models.</p>
    </div>
    ${
      !configured
        ? `<div class="banner warning"><span>⚠️</span><div>Configure <code>GEMINI_API_KEY</code> on the server to enable real AI image generation. Paid tier API key is required for <code>gemini-nano-banana-3</code>.</div></div>`
        : ''
    }
    <div class="card">
      <div class="field">
        <label for="img-prompt">Describe your image</label>
        <textarea id="img-prompt" class="textarea" placeholder="e.g., A serene sunrise over the Brahmaputra river in Assam with glowing blue and purple reflections, misty mountains..."></textarea>
      </div>
      <div class="grid-3">
        <div class="field">
          <label for="img-style">Style</label>
          <select id="img-style" class="select">
            ${styles.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="img-ratio">Aspect Ratio</label>
          <select id="img-ratio" class="select">
            ${ratios.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="img-model">Image Model</label>
          <select id="img-model" class="select">
            ${imgModels
              .map(
                (m) =>
                  `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}${m.tier === 'paid_key_required' ? ' (Paid key)' : ''}${!m.available ? ' — unavailable' : ''}</option>`
              )
              .join('')}
          </select>
        </div>
      </div>
      <button type="button" id="btn-generate-img" class="btn btn-primary" ${!configured ? 'disabled' : ''}>
        ✨ Generate Image
      </button>
    </div>

    <div id="img-preview-card" class="card hidden"></div>

    <div class="section-heading">
      <h2>Generation History</h2>
    </div>
    <div id="img-history-grid" class="image-grid">
      <p style="color:var(--text-muted);font-size:0.88rem;">Loading history...</p>
    </div>
  `;

  const loadHistory = async () => {
    const grid = container.querySelector('#img-history-grid');
    try {
      const data = await apiRequest('/api/images');
      const imgs = data.images || [];
      if (!imgs.length) {
        grid.innerHTML = `<p style="color:var(--text-muted);font-size:0.88rem;">No generated images yet.</p>`;
        return;
      }
      grid.innerHTML = imgs
        .map(
          (img) => `
        <div class="image-card">
          ${img.url ? `<img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.prompt)}" loading="lazy">` : `<div style="aspect-ratio:1;display:grid;place-items:center;background:var(--bg-elevated);font-size:0.78rem;color:var(--text-muted);padding:12px;text-align:center;">Stored without bucket URL<br>(enable Firebase Storage)</div>`}
          <div class="image-card-body">
            <p>${escapeHtml(img.prompt)}</p>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <span class="badge badge-info">${escapeHtml(img.aspectRatio)}</span>
              <div style="display:flex;gap:4px;">
                ${img.url ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(img.url)}" download="mygpt-${escapeHtml(img.imageId)}.png">⬇</a>` : ''}
                <button type="button" class="btn btn-danger btn-sm" data-del-img="${escapeHtml(img.imageId)}">🗑</button>
              </div>
            </div>
          </div>
        </div>`
        )
        .join('');
      grid.querySelectorAll('[data-del-img]').forEach((b) =>
        b.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: 'Delete Image?', message: 'Remove this image from your history?', confirmLabel: 'Delete', danger: true });
          if (!ok) return;
          await apiRequest(`/api/images/${b.dataset.delImg}`, { method: 'DELETE' });
          toast('Image deleted', 'success');
          loadHistory();
        })
      );
    } catch (err) {
      grid.innerHTML = `<p style="color:var(--text-muted);font-size:0.88rem;">${escapeHtml(err.message)}</p>`;
    }
  };
  loadHistory();

  container.querySelector('#btn-generate-img')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const prompt = container.querySelector('#img-prompt').value.trim();
    if (prompt.length < 3) return toast('Please enter a detailed image description.', 'warning');

    btn.disabled = true;
    btn.textContent = 'Generating...';
    const previewCard = container.querySelector('#img-preview-card');
    previewCard.classList.remove('hidden');
    previewCard.innerHTML = `<div style="display:flex;align-items:center;gap:12px;padding:18px;"><div class="spinner"></div><span>Creating your image with AI...</span></div>`;

    try {
      const resp = await apiRequest('/api/images/generate', {
        method: 'POST',
        body: {
          prompt,
          style: container.querySelector('#img-style').value,
          aspectRatio: container.querySelector('#img-ratio').value,
          model: container.querySelector('#img-model').value,
        },
      });
      const img = resp.image;
      previewCard.innerHTML = `
        <h3>Generated Result</h3>
        <img src="${escapeHtml(img.dataUrl)}" alt="${escapeHtml(img.prompt)}" style="width:100%;max-height:520px;object-fit:contain;border-radius:14px;background:#000;">
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px;">
          <a href="${escapeHtml(img.dataUrl)}" download="mygpt-ai-image.png" class="btn btn-primary btn-sm">⬇ Download Image</a>
          <span class="badge badge-info">${escapeHtml(img.model)}</span>
          <span class="badge badge-ok">${escapeHtml(img.aspectRatio)}</span>
        </div>
      `;
      toast('Image generated!', 'success');
      loadHistory();
    } catch (err) {
      previewCard.innerHTML = `<div class="banner danger">${escapeHtml(err.message)}</div>`;
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '✨ Generate Image';
    }
  });
}

// ============================================================
// DOCUMENT ASSISTANT
// ============================================================
export function renderDocumentsView(container, ctx) {
  const { state, actions } = ctx;
  const maxMb = state.config?.limits?.maxFileSizeMb || 10;

  container.innerHTML = `
    <div class="page-header">
      <h1>📄 Document Assistant</h1>
      <p>Upload PDF, TXT, or DOCX files (max ${maxMb} MB) to summarize, extract key points, generate notes, or ask questions.</p>
    </div>
    <div id="doc-dropzone" class="card dropzone" tabindex="0" role="button" aria-label="Upload PDF, TXT, or DOCX document">
      <div style="font-size:2.4rem;margin-bottom:8px;">📂</div>
      <strong>Click or drag a document here</strong>
      <p style="margin:6px 0 0;color:var(--text-muted);font-size:0.84rem;">Supported: PDF, TXT, DOCX • Max ${maxMb} MB • Secure server-side validation</p>
      <input id="doc-page-file" type="file" accept=".pdf,.txt,.docx" class="hidden">
    </div>
    <div id="doc-result" class="card hidden"></div>
  `;

  const dropzone = container.querySelector('#doc-dropzone');
  const fileInput = container.querySelector('#doc-page-file');
  const resultEl = container.querySelector('#doc-result');

  const processDoc = async (file) => {
    if (!file) return;
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = `<div style="display:flex;align-items:center;gap:10px;"><div class="spinner"></div><span>Extracting and validating ${escapeHtml(file.name)}...</span></div>`;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { document: doc } = await apiRequest('/api/documents/parse', { method: 'POST', body: fd });
      state.activeDoc = doc;

      resultEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <div>
            <h3 style="margin:0;">${escapeHtml(doc.name)}</h3>
            <small style="color:var(--text-muted);">${formatBytes(doc.size)} • ${doc.wordCount.toLocaleString()} words${doc.pageCount ? ` • ${doc.pageCount} pages` : ''}</small>
          </div>
          <span class="badge badge-ok">Validated</span>
        </div>
        ${doc.preview ? `<pre style="white-space:pre-wrap;font-size:0.8rem;background:var(--bg-input);padding:12px;border-radius:10px;max-height:180px;overflow:auto;color:var(--text-secondary);">${escapeHtml(doc.preview)}${doc.charCount > 600 ? '...' : ''}</pre>` : '<p style="font-size:0.85rem;color:var(--text-secondary);">PDF attached for multimodal Gemini analysis.</p>'}
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;">
          <button type="button" class="btn btn-primary btn-sm" data-doc-act="Summarize this document clearly with headings and bullet points.">Summarize</button>
          <button type="button" class="btn btn-secondary btn-sm" data-doc-act="Extract the most important key points and takeaways from this document.">Key Points</button>
          <button type="button" class="btn btn-secondary btn-sm" data-doc-act="Explain the difficult concepts in this document in simple, beginner-friendly language.">Explain Simply</button>
          <button type="button" class="btn btn-secondary btn-sm" data-doc-act="Generate structured study notes from this document.">Generate Notes</button>
        </div>
        <div class="field" style="margin-top:14px;">
          <label for="doc-custom-q">Ask a specific question about this document</label>
          <div style="display:flex;gap:8px;">
            <input id="doc-custom-q" class="input" type="text" placeholder="e.g., What are the main conclusions in section 2?">
            <button type="button" id="doc-ask-btn" class="btn btn-primary btn-sm">Ask</button>
          </div>
        </div>
      `;

      const sendWithDoc = (prompt) => {
        state.pendingAttachments = [
          {
            kind: doc.kind,
            name: doc.name,
            mimeType: doc.mimeType,
            textContent: doc.textContent,
            base64Data: doc.base64Data,
            size: doc.size,
          },
        ];
        actions.startNewChat();
        actions.sendPrompt(prompt);
      };

      resultEl.querySelectorAll('[data-doc-act]').forEach((b) =>
        b.addEventListener('click', () => sendWithDoc(b.dataset.docAct))
      );
      resultEl.querySelector('#doc-ask-btn')?.addEventListener('click', () => {
        const q = resultEl.querySelector('#doc-custom-q').value.trim();
        if (!q) return toast('Enter a question first.', 'warning');
        sendWithDoc(q);
      });
    } catch (err) {
      resultEl.innerHTML = `<div class="banner danger">${escapeHtml(err.message)}</div>`;
      toast(err.message, 'error');
    }
  };

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    processDoc(e.dataTransfer?.files?.[0]);
  });
  fileInput.addEventListener('change', (e) => processDoc(e.target.files?.[0]));
}

// ============================================================
// AI MEMORIES
// ============================================================
export async function renderMemoriesView(container, ctx) {
  const { state } = ctx || {};
  const isLocal = Boolean(state?.user?.isLocal);

  container.innerHTML = `
    <div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;">
      <div>
        <h1>🧠 AI Memory</h1>
        <p>Control what MYGPT AI remembers about your preferences. Never store sensitive secrets here.</p>
      </div>
      <button type="button" id="btn-clear-memories" class="btn btn-danger btn-sm">Clear All Memories</button>
    </div>
    <div class="card">
      <h3>Add a new memory</h3>
      <div class="grid-2">
        <input id="mem-input" class="input" type="text" placeholder="e.g., I prefer concise explanations in Hindi, Assamese, or English.">
        <div style="display:flex;gap:8px;">
          <select id="mem-category" class="select">
            <option value="preference">Preference</option>
            <option value="learning">Learning</option>
            <option value="work">Work</option>
            <option value="goal">Goal</option>
            <option value="style">Style</option>
            <option value="fact">Fact</option>
          </select>
          <button type="button" id="btn-add-mem" class="btn btn-primary btn-sm">Save</button>
        </div>
      </div>
    </div>
    <div id="mem-list" class="card">Loading memories...</div>
  `;

  const getLocal = () => {
    try {
      const k = `mygpt_local_data_v1_${state.user.userId}`;
      return JSON.parse(localStorage.getItem(k) || '{"memories":[]}');
    } catch {
      return { memories: [] };
    }
  };
  const setLocal = (d) => {
    try {
      localStorage.setItem(`mygpt_local_data_v1_${state.user.userId}`, JSON.stringify(d));
    } catch {}
  };

  const loadMemories = async () => {
    const list = container.querySelector('#mem-list');
    try {
      const memories = isLocal ? getLocal().memories || [] : (await apiRequest('/api/memories')).memories || [];
      if (!memories.length) {
        list.innerHTML = `<p style="color:var(--text-muted);margin:0;">No memories saved yet. Add your first preference above.</p>`;
        return;
      }
      list.innerHTML = memories
        .map(
          (m) => `
        <div class="setting-row">
          <div style="flex:1;min-width:0;">
            <strong>${escapeHtml(m.content)}</strong>
            <small><span class="badge badge-info">${escapeHtml(m.category)}</span> • ${formatDate(m.createdAt)}</small>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-secondary btn-sm" data-edit-mem="${escapeHtml(m.memoryId)}" data-mem-text="${escapeHtml(m.content)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-del-mem="${escapeHtml(m.memoryId)}">Delete</button>
          </div>
        </div>`
        )
        .join('');

      list.querySelectorAll('[data-edit-mem]').forEach((b) =>
        b.addEventListener('click', async () => {
          const updated = await promptDialog({ title: 'Edit Memory', label: 'Memory text', defaultValue: b.dataset.memText });
          if (!updated) return;
          if (isLocal) {
            const d = getLocal();
            const item = (d.memories || []).find((x) => x.memoryId === b.dataset.editMem);
            if (item) item.content = updated;
            setLocal(d);
          } else {
            await apiRequest(`/api/memories/${b.dataset.editMem}`, { method: 'PATCH', body: { content: updated } });
          }
          toast('Memory updated', 'success');
          loadMemories();
        })
      );
      list.querySelectorAll('[data-del-mem]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (isLocal) {
            const d = getLocal();
            d.memories = (d.memories || []).filter((x) => x.memoryId !== b.dataset.delMem);
            setLocal(d);
          } else {
            await apiRequest(`/api/memories/${b.dataset.delMem}`, { method: 'DELETE' });
          }
          toast('Memory deleted', 'success');
          loadMemories();
        })
      );
    } catch (err) {
      list.innerHTML = `<p style="color:var(--text-muted);margin:0;">${escapeHtml(err.message)}</p>`;
    }
  };
  loadMemories();

  container.querySelector('#btn-add-mem')?.addEventListener('click', async () => {
    const input = container.querySelector('#mem-input');
    const content = input.value.trim();
    const category = container.querySelector('#mem-category').value;
    if (content.length < 2) return toast('Enter a memory first.', 'warning');
    if (isLocal) {
      const d = getLocal();
      d.memories = d.memories || [];
      d.memories.unshift({ memoryId: `m_${Date.now()}`, content, category, approved: true, createdAt: new Date().toISOString() });
      setLocal(d);
    } else {
      await apiRequest('/api/memories', { method: 'POST', body: { content, category } });
    }
    input.value = '';
    toast('Memory saved', 'success');
    loadMemories();
  });

  container.querySelector('#btn-clear-memories')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Clear All Memories?',
      message: 'This will permanently erase every memory saved for your account.',
      confirmLabel: 'Clear All',
      danger: true,
    });
    if (!ok) return;
    if (isLocal) {
      const d = getLocal();
      d.memories = [];
      setLocal(d);
    } else {
      await apiRequest('/api/memories/all/clear', { method: 'DELETE' });
    }
    toast('All memories cleared', 'success');
    loadMemories();
  });
}

// ============================================================
// HISTORY & ARCHIVE
// ============================================================
export async function renderHistoryView(container, ctx) {
  const { actions } = ctx;
  let showArchived = false;
  let query = '';

  container.innerHTML = `
    <div class="page-header">
      <h1>🕒 Chat History & Archive</h1>
      <p>Search, organize, rename, archive, restore, or delete your conversations.</p>
    </div>
    <div class="card" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
      <input id="hist-search" class="input" type="search" placeholder="Search conversations..." style="flex:1;min-width:200px;">
      <button type="button" id="hist-tab-active" class="btn btn-primary btn-sm">Active</button>
      <button type="button" id="hist-tab-archived" class="btn btn-secondary btn-sm">Archived</button>
    </div>
    <div id="hist-list" class="card">Loading...</div>
  `;

  const load = async () => {
    const list = container.querySelector('#hist-list');
    try {
      const qs = new URLSearchParams({ archived: String(showArchived), search: query });
      const { conversations } = await apiRequest(`/api/conversations?${qs}`);
      if (!conversations?.length) {
        list.innerHTML = `<p style="color:var(--text-muted);margin:0;">No ${showArchived ? 'archived' : 'active'} conversations found.</p>`;
        return;
      }
      list.innerHTML = conversations
        .map(
          (c) => `
        <div class="setting-row">
          <div style="flex:1;min-width:0;cursor:pointer;" data-open="${escapeHtml(c.conversationId)}">
            <strong>${c.pinned ? '📌 ' : ''}${escapeHtml(c.title)}</strong>
            <small>${escapeHtml(c.folder || 'General')} • ${formatDate(c.updatedAt)} • ${c.messageCount || 0} msgs</small>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:4px;">
            <button type="button" class="btn btn-secondary btn-sm" data-pin="${escapeHtml(c.conversationId)}" data-val="${!c.pinned}">${c.pinned ? 'Unpin' : 'Pin'}</button>
            <button type="button" class="btn btn-secondary btn-sm" data-folder="${escapeHtml(c.conversationId)}" data-val="${escapeHtml(c.folder || 'General')}">Folder</button>
            <button type="button" class="btn btn-secondary btn-sm" data-ren="${escapeHtml(c.conversationId)}" data-val="${escapeHtml(c.title)}">Rename</button>
            <button type="button" class="btn btn-secondary btn-sm" data-arch="${escapeHtml(c.conversationId)}" data-val="${!c.archived}">${c.archived ? 'Restore' : 'Archive'}</button>
            <button type="button" class="btn btn-danger btn-sm" data-del="${escapeHtml(c.conversationId)}">Delete</button>
          </div>
        </div>`
        )
        .join('');

      list.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => actions.openConversation(el.dataset.open)));
      list.querySelectorAll('[data-pin]').forEach((el) =>
        el.addEventListener('click', async () => {
          await apiRequest(`/api/conversations/${el.dataset.pin}`, { method: 'PATCH', body: { pinned: el.dataset.val === 'true' } });
          await actions.refreshConversations();
          load();
        })
      );
      list.querySelectorAll('[data-folder]').forEach((el) =>
        el.addEventListener('click', async () => {
          const f = await promptDialog({ title: 'Move to Folder', label: 'Folder name', defaultValue: el.dataset.val });
          if (!f) return;
          await apiRequest(`/api/conversations/${el.dataset.folder}`, { method: 'PATCH', body: { folder: f } });
          load();
        })
      );
      list.querySelectorAll('[data-ren]').forEach((el) =>
        el.addEventListener('click', async () => {
          const title = await promptDialog({ title: 'Rename Chat', label: 'New title', defaultValue: el.dataset.val });
          if (!title) return;
          await actions.renameConversation(el.dataset.ren, title);
          load();
        })
      );
      list.querySelectorAll('[data-arch]').forEach((el) =>
        el.addEventListener('click', async () => {
          await actions.archiveConversation(el.dataset.arch, el.dataset.val === 'true');
          load();
        })
      );
      list.querySelectorAll('[data-del]').forEach((el) =>
        el.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: 'Delete Chat?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true });
          if (!ok) return;
          await actions.deleteConversation(el.dataset.del);
          load();
        })
      );
    } catch (err) {
      list.innerHTML = `<p style="color:var(--text-muted);margin:0;">${escapeHtml(err.message)}</p>`;
    }
  };
  load();

  const tabA = container.querySelector('#hist-tab-active');
  const tabB = container.querySelector('#hist-tab-archived');
  tabA.addEventListener('click', () => {
    showArchived = false;
    tabA.className = 'btn btn-primary btn-sm';
    tabB.className = 'btn btn-secondary btn-sm';
    load();
  });
  tabB.addEventListener('click', () => {
    showArchived = true;
    tabB.className = 'btn btn-primary btn-sm';
    tabA.className = 'btn btn-secondary btn-sm';
    load();
  });
  container.querySelector('#hist-search').addEventListener('input', (e) => {
    query = e.target.value;
    load();
  });
}

// ============================================================
// AI MODELS
// ============================================================
export function renderModelsView(container, ctx) {
  const models = ctx.state.config?.models || [];
  container.innerHTML = `
    <div class="page-header">
      <h1>🤖 AI Model Management</h1>
      <p>Live availability reflects only models whose provider API keys are configured on the server.</p>
    </div>
    <div class="grid-2">
      ${models
        .map(
          (m) => `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;">
            <div>
              <h3 style="margin:0;">${escapeHtml(m.name)}</h3>
              <small style="color:var(--text-muted);">${escapeHtml(m.provider.toUpperCase())} • ${escapeHtml(m.type)} • ${escapeHtml(m.contextWindow)}</small>
            </div>
            <span class="badge ${m.available ? 'badge-ok' : 'badge-warn'}">${m.available ? 'Available' : 'Unavailable'}</span>
          </div>
          <p style="font-size:0.84rem;color:var(--text-secondary);margin:0 0 10px;">${escapeHtml(m.description)}</p>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${(m.capabilities || []).map((c) => `<span class="badge badge-info">${escapeHtml(c)}</span>`).join('')}
            ${m.tier === 'paid_key_required' ? `<span class="badge badge-warn">Paid API Key</span>` : ''}
          </div>
          ${!m.available && m.unavailableReason ? `<p style="font-size:0.78rem;color:var(--status-warning);margin:10px 0 0;">${escapeHtml(m.unavailableReason)}</p>` : ''}
        </div>`
        )
        .join('')}
    </div>
  `;
}

// ============================================================
// PROFILE
// ============================================================
export async function renderProfileView(container, ctx) {
  const { state, actions } = ctx;
  const user = state.user || {};
  let usageData = null;
  try {
    usageData = await apiRequest('/api/settings/usage');
  } catch {}
  const today = usageData?.usage?.today || { requestCount: 0, tokenUsage: 0, imageCount: 0 };
  const limits = usageData?.limits || { dailyRequests: 50, dailyTokens: 100000, dailyImages: 10, plan: 'free' };

  container.innerHTML = `
    <div class="page-header">
      <h1>👤 Profile & Account</h1>
      <p>Manage your account, security, and daily usage statistics.</p>
    </div>
    <div class="card" style="display:flex;flex-wrap:wrap;align-items:center;gap:16px;">
      <div class="avatar" style="width:68px;height:68px;font-size:1.6rem;">
        ${user.profilePicture ? `<img src="${escapeHtml(user.profilePicture)}" alt="">` : escapeHtml((user.name || 'U')[0].toUpperCase())}
      </div>
      <div style="flex:1;min-width:200px;">
        <h2 style="margin:0;">${escapeHtml(user.name || 'User')}</h2>
        <p style="margin:2px 0 8px;color:var(--text-secondary);font-size:0.9rem;">${escapeHtml(user.email || '')}</p>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <span class="badge badge-info">${escapeHtml((limits.plan || 'free').toUpperCase())} PLAN</span>
          <span class="badge ${user.emailVerified ? 'badge-ok' : 'badge-warn'}">${user.emailVerified ? 'Email Verified' : 'Email Unverified'}</span>
          ${user.isAdmin ? `<span class="badge badge-ok">Admin</span>` : ''}
        </div>
      </div>
      ${!user.emailVerified ? `<button type="button" id="prof-resend-verify" class="btn btn-secondary btn-sm">Resend Verification</button>` : ''}
      <button type="button" id="prof-logout" class="btn btn-secondary btn-sm">Logout</button>
    </div>

    <div class="grid-3" style="margin-bottom:14px;">
      <div class="stat-card">
        <div class="stat-label">Requests Today</div>
        <div class="stat-value">${today.requestCount} <small style="font-size:0.85rem;color:var(--text-muted);">/ ${limits.dailyRequests}</small></div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, (today.requestCount / Math.max(1, limits.dailyRequests)) * 100)}%"></div></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Tokens Today</div>
        <div class="stat-value">${Number(today.tokenUsage || 0).toLocaleString()}</div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, (today.tokenUsage / Math.max(1, limits.dailyTokens)) * 100)}%"></div></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Images Today</div>
        <div class="stat-value">${today.imageCount} <small style="font-size:0.85rem;color:var(--text-muted);">/ ${limits.dailyImages}</small></div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, (today.imageCount / Math.max(1, limits.dailyImages)) * 100)}%"></div></div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3>Edit Profile</h3>
        <div class="field">
          <label for="prof-name">Display Name</label>
          <input id="prof-name" class="input" type="text" value="${escapeHtml(user.name || '')}">
        </div>
        <div class="field">
          <label for="prof-pic">Profile Picture URL (https://)</label>
          <input id="prof-pic" class="input" type="url" value="${escapeHtml(user.profilePicture || '')}" placeholder="https://...">
        </div>
        <button type="button" id="prof-save-btn" class="btn btn-primary btn-sm">Save Profile</button>
      </div>

      <div class="card">
        <h3>Change Password</h3>
        <div class="field">
          <label for="pw-cur">Current Password</label>
          <input id="pw-cur" class="input" type="password">
        </div>
        <div class="field">
          <label for="pw-new">New Password</label>
          <input id="pw-new" class="input" type="password" placeholder="Minimum 6 characters">
        </div>
        <button type="button" id="pw-change-btn" class="btn btn-secondary btn-sm">Update Password</button>
      </div>
    </div>

    <div class="card" style="border-color:rgba(239,68,68,0.35);">
      <h3 style="color:#f87171;">Danger Zone</h3>
      <p style="font-size:0.86rem;color:var(--text-secondary);">Permanently delete your account, conversations, memories, images, and settings.</p>
      <button type="button" id="prof-delete-acc" class="btn btn-danger btn-sm">Delete Account Permanently</button>
    </div>
  `;

  container.querySelector('#prof-resend-verify')?.addEventListener('click', async () => {
    try {
      await resendVerification();
      toast('Verification email sent!', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  });

  container.querySelector('#prof-logout')?.addEventListener('click', async () => {
    await actions.logout();
  });

  container.querySelector('#prof-save-btn')?.addEventListener('click', async () => {
    const name = container.querySelector('#prof-name').value.trim();
    const profilePicture = container.querySelector('#prof-pic').value.trim();
    try {
      await actions.updateProfile({ name, profilePicture });
      toast('Profile updated!', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  });

  container.querySelector('#pw-change-btn')?.addEventListener('click', async () => {
    const cur = container.querySelector('#pw-cur').value;
    const nw = container.querySelector('#pw-new').value;
    if (!cur || nw.length < 6) return toast('Enter current password and new password (6+ chars).', 'warning');
    try {
      await actions.changePassword(cur, nw);
      toast('Password updated successfully!', 'success');
      container.querySelector('#pw-cur').value = '';
      container.querySelector('#pw-new').value = '';
    } catch (e) {
      toast(e.message, 'error');
    }
  });

  container.querySelector('#prof-delete-acc')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Delete Account Forever?',
      message: 'This permanently deletes your MYGPT AI profile, chats, memories, and images. This action cannot be undone.',
      confirmLabel: 'Delete Account',
      danger: true,
    });
    if (!ok) return;
    try {
      await actions.deleteAccount();
      toast('Account deleted.', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  });
}

// ============================================================
// SETTINGS
// ============================================================
export function renderSettingsView(container, ctx) {
  const { state, actions } = ctx;
  const s = state.settings || {};
  const ai = s.aiPreferences || {};
  const vs = s.voiceSettings || {};
  const chatModels = (state.config?.models || []).filter((m) => m.type === 'chat');
  const personalities = state.config?.personalities || [];
  const voices = listVoices();
  const languages = state.config?.languages || [
    { code: 'auto', name: 'Auto-Detect (Any Language)', native: 'Auto' },
    { code: 'en', name: 'English', native: 'English' },
    { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
    { code: 'as', name: 'Assamese', native: 'অসমীয়া' },
    { code: 'bn', name: 'Bengali', native: 'বাংলা' },
    { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
    { code: 'te', name: 'Telugu', native: 'తెలుగు' },
    { code: 'mr', name: 'Marathi', native: 'मराठी' },
    { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી' },
    { code: 'es', name: 'Spanish', native: 'Español' },
    { code: 'fr', name: 'French', native: 'Français' },
    { code: 'ar', name: 'Arabic', native: 'العربية' },
    { code: 'ja', name: 'Japanese', native: '日本語' },
  ];
  const ttsVoices = state.config?.ttsVoices || [
    { id: 'Fola', name: 'Fola (Default Neural)', gender: 'female', style: 'Warm & natural' },
    { id: 'Aoede', name: 'Aoede', gender: 'female', style: 'Expressive' },
    { id: 'Kore', name: 'Kore', gender: 'female', style: 'Firm & clear' },
    { id: 'Zephyr', name: 'Zephyr', gender: 'female', style: 'Soft & calm' },
    { id: 'Charon', name: 'Charon', gender: 'male', style: 'Informative' },
    { id: 'Fenrir', name: 'Fenrir', gender: 'male', style: 'Energetic' },
    { id: 'Orus', name: 'Orus', gender: 'male', style: 'Deep' },
    { id: 'Puck', name: 'Puck', gender: 'male', style: 'Friendly' },
  ];

  const accents = [
    { id: 'cosmic', color: 'linear-gradient(135deg,#00d4ff,#3b82f6,#8b5cf6)' },
    { id: 'cyan', color: 'linear-gradient(135deg,#22d3ee,#0284c7)' },
    { id: 'emerald', color: 'linear-gradient(135deg,#34d399,#0ea5e9)' },
    { id: 'sunset', color: 'linear-gradient(135deg,#fbbf24,#f97316,#ec4899)' },
    { id: 'rose', color: 'linear-gradient(135deg,#fb7185,#8b5cf6)' },
  ];

  container.innerHTML = `
    <div class="page-header">
      <h1>⚙️ Settings</h1>
      <p>Customize appearance, any language, any voice, AI behavior, server connection, and privacy.</p>
    </div>

    <div class="card">
      <h3>Appearance & Language</h3>
      <div class="setting-row">
        <div><strong>Theme</strong><small>Switch between Dark, Light, or System preference</small></div>
        <select id="set-theme" class="select" style="width:auto;">
          <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark</option>
          <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light</option>
          <option value="system" ${s.theme === 'system' ? 'selected' : ''}>System</option>
        </select>
      </div>
      <div class="setting-row">
        <div><strong>Accent Color</strong><small>Highlight gradients across buttons and glows</small></div>
        <div class="accent-swatches">
          ${accents
            .map(
              (a) =>
                `<button type="button" class="swatch ${s.accent === a.id ? 'active' : ''}" data-accent="${a.id}" style="background:${a.color};" aria-label="Accent ${a.id}"></button>`
            )
            .join('')}
        </div>
      </div>
      <div class="setting-row">
        <div><strong>Language (28+ supported)</strong><small>Auto-detect lets you talk in ANY language naturally</small></div>
        <select id="set-lang" class="select" style="width:auto;max-width:240px;">
          ${languages
            .map(
              (l) =>
                `<option value="${escapeHtml(l.code)}" ${s.language === l.code ? 'selected' : ''}>${escapeHtml(l.native)} — ${escapeHtml(l.name)}</option>`
            )
            .join('')}
        </select>
      </div>
    </div>

    <div class="card">
      <h3>AI Preferences</h3>
      <div class="setting-row">
        <div><strong>Default Model</strong><small>Used when starting a new chat</small></div>
        <select id="set-model" class="select" style="width:auto;max-width:220px;">
          ${chatModels.map((m) => `<option value="${escapeHtml(m.id)}" ${ai.defaultModel === m.id ? 'selected' : ''}>${escapeHtml(m.name)}</option>`).join('')}
        </select>
      </div>
      <div class="setting-row">
        <div><strong>Default Personality</strong><small>Assistant tone and expertise mode</small></div>
        <select id="set-personality" class="select" style="width:auto;">
          ${personalities.map((p) => `<option value="${escapeHtml(p.id)}" ${ai.defaultPersonality === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>
      <div class="setting-row">
        <div><strong>Response Style</strong><small>Concise, balanced, or detailed answers</small></div>
        <select id="set-style" class="select" style="width:auto;">
          <option value="concise" ${ai.responseStyle === 'concise' ? 'selected' : ''}>Concise</option>
          <option value="balanced" ${ai.responseStyle === 'balanced' ? 'selected' : ''}>Balanced</option>
          <option value="detailed" ${ai.responseStyle === 'detailed' ? 'selected' : ''}>Detailed</option>
        </select>
      </div>
      <div class="setting-row">
        <div><strong>Creativity (Temperature): <span id="creativity-val">${ai.creativity ?? 0.7}</span></strong><small>Lower = focused, Higher = creative</small></div>
        <input id="set-creativity" type="range" min="0" max="1.5" step="0.1" value="${ai.creativity ?? 0.7}" style="width:140px;">
      </div>
      <div class="field" style="margin-top:12px;">
        <label for="set-custom-inst">Custom Instructions</label>
        <textarea id="set-custom-inst" class="textarea" placeholder="Tell MYGPT AI how you'd like it to respond across chats...">${escapeHtml(ai.customInstructions || '')}</textarea>
      </div>
    </div>

    <div class="card">
      <h3>Voice Assistant (Any Voice & Language)</h3>
      <div class="setting-row">
        <div><strong>Voice Gender Preference</strong><small>Filter male or female voices where available</small></div>
        <select id="set-vgender" class="select" style="width:auto;">
          <option value="any" ${vs.gender === 'any' ? 'selected' : ''}>Any / Default</option>
          <option value="female" ${vs.gender === 'female' ? 'selected' : ''}>Female</option>
          <option value="male" ${vs.gender === 'male' ? 'selected' : ''}>Male</option>
        </select>
      </div>
      <div class="setting-row">
        <div><strong>Device / Browser Voice (${voices.length} loaded)</strong><small>Pick any installed voice on your phone or computer</small></div>
        <select id="set-voice-uri" class="select" style="width:auto;max-width:240px;">
          <option value="">Auto-select best voice</option>
          ${voices.map((v) => `<option value="${escapeHtml(v.voiceURI)}" ${vs.voiceURI === v.voiceURI ? 'selected' : ''}>${escapeHtml(v.name)} (${escapeHtml(v.lang)})</option>`).join('')}
        </select>
      </div>
      <div class="setting-row">
        <div><strong>Gemini Neural Voice</strong><small>Used when Gemini Server TTS is enabled</small></div>
        <select id="set-voice-name" class="select" style="width:auto;max-width:240px;">
          ${ttsVoices
            .map(
              (v) =>
                `<option value="${escapeHtml(v.id)}" ${vs.voiceName === v.id ? 'selected' : ''}>${escapeHtml(v.name)} — ${escapeHtml(v.gender)}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="setting-row">
        <div><strong>Speech Speed: <span id="vrate-val">${vs.rate ?? 1.0}x</span></strong><small>Adjust voice playback pace</small></div>
        <input id="set-vrate" type="range" min="0.6" max="1.8" step="0.1" value="${vs.rate ?? 1.0}" style="width:140px;">
      </div>
      <div class="setting-row">
        <div><strong>Voice Pitch: <span id="vpitch-val">${vs.pitch ?? 1.0}</span></strong><small>Make voice deeper or brighter</small></div>
        <input id="set-vpitch" type="range" min="0.6" max="1.6" step="0.1" value="${vs.pitch ?? 1.0}" style="width:140px;">
      </div>
      <div class="setting-row">
        <div><strong>Auto-play Voice Replies</strong><small>Automatically read assistant replies aloud</small></div>
        <label class="switch"><input id="set-autoplay" type="checkbox" ${vs.autoPlay ? 'checked' : ''}><span class="slider"></span></label>
      </div>
      <div class="setting-row">
        <div><strong>Continuous Hands-Free Mode</strong><small>Listen again automatically after AI finishes speaking</small></div>
        <label class="switch"><input id="set-continuous" type="checkbox" ${vs.continuousMode ? 'checked' : ''}><span class="slider"></span></label>
      </div>
      <div class="setting-row">
        <div><strong>Use Gemini Server TTS</strong><small>Higher quality neural speech when GEMINI_API_KEY is active</small></div>
        <label class="switch"><input id="set-servertss" type="checkbox" ${vs.useServerTts ? 'checked' : ''}><span class="slider"></span></label>
      </div>
      <div style="display:flex;gap:8px;margin-top:10px;">
        <button type="button" id="btn-test-voice" class="btn btn-secondary btn-sm">🔊 Test Selected Voice</button>
        <button type="button" id="btn-stop-voice" class="btn btn-secondary btn-sm">⏹ Stop</button>
      </div>
    </div>

    <div class="card">
      <h3>AI & Server Connection</h3>
      <p style="font-size:0.82rem;color:var(--text-secondary);margin:0 0 10px;">
        <strong>Option 1 (Recommended for web/production):</strong> Connect your deployed MYGPT AI HTTPS server URL (keeps API keys strictly on the server).
      </p>
      <div class="field">
        <label for="set-server-url">Backend Server URL (optional)</label>
        <input id="set-server-url" class="input" type="url" placeholder="https://your-mygpt-server.example.com" value="${escapeHtml(actions.getApiBase?.() || '')}">
      </div>
      <button type="button" id="btn-save-server-url" class="btn btn-secondary btn-sm">Save & Reconnect</button>
      <hr style="border:none;border-top:1px solid var(--border-subtle);margin:16px 0;">
      <p style="font-size:0.82rem;color:var(--text-secondary);margin:0 0 10px;">
        <strong>Option 2 (Personal APK / On-Device Only):</strong> Paste your own Gemini API key here. It stays <em>only on this device</em> (never committed to GitHub or shared).
      </p>
      <div class="field">
        <label for="set-gemini-key">Personal Gemini API Key (optional)</label>
        <input id="set-gemini-key" class="input" type="password" autocomplete="off" placeholder="Paste your personal Google AI Studio key" value="${escapeHtml(actions.getLocalKey?.() || '')}">
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" id="btn-save-gemini-key" class="btn btn-primary btn-sm">Save Key on Device</button>
        <button type="button" id="btn-clear-gemini-key" class="btn btn-danger btn-sm">Remove Key</button>
      </div>
    </div>

    <div class="card">
      <h3>Privacy & Controls</h3>
      <div class="setting-row">
        <div><strong>Save Chat History</strong><small>Store conversations securely</small></div>
        <label class="switch"><input id="set-savehist" type="checkbox" ${s.saveHistory !== false ? 'checked' : ''}><span class="slider"></span></label>
      </div>
      <div class="setting-row">
        <div><strong>Enable AI Memory</strong><small>Allow assistant to use your approved memories</small></div>
        <label class="switch"><input id="set-memenabled" type="checkbox" ${s.memoryEnabled !== false ? 'checked' : ''}><span class="slider"></span></label>
      </div>
      <div class="setting-row">
        <div><strong>Notifications</strong><small>Show in-app alerts and reminders</small></div>
        <label class="switch"><input id="set-notif" type="checkbox" ${s.notifications !== false ? 'checked' : ''}><span class="slider"></span></label>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;">
        <button type="button" id="btn-save-settings" class="btn btn-primary">Save All Settings</button>
        <button type="button" id="btn-clear-all-chats" class="btn btn-danger btn-sm">Clear All Chat History</button>
        <button type="button" id="btn-about-app" class="btn btn-secondary btn-sm">About & Terms</button>
      </div>
    </div>
  `;

  container.querySelector('#set-theme').addEventListener('change', (e) => applyTheme(e.target.value));
  container.querySelectorAll('[data-accent]').forEach((sw) =>
    sw.addEventListener('click', () => {
      container.querySelectorAll('[data-accent]').forEach((x) => x.classList.remove('active'));
      sw.classList.add('active');
      applyAccent(sw.dataset.accent);
    })
  );
  container.querySelector('#set-creativity').addEventListener('input', (e) => {
    container.querySelector('#creativity-val').textContent = e.target.value;
  });
  container.querySelector('#set-vrate').addEventListener('input', (e) => {
    container.querySelector('#vrate-val').textContent = `${e.target.value}x`;
  });
  container.querySelector('#set-vpitch').addEventListener('input', (e) => {
    container.querySelector('#vpitch-val').textContent = e.target.value;
  });

  container.querySelector('#btn-test-voice').addEventListener('click', () => {
    const previewVoiceSettings = {
      gender: container.querySelector('#set-vgender').value,
      voiceURI: container.querySelector('#set-voice-uri').value,
      voiceName: container.querySelector('#set-voice-name').value,
      rate: Number(container.querySelector('#set-vrate').value),
      pitch: Number(container.querySelector('#set-vpitch').value),
      lang: container.querySelector('#set-lang').value,
      useServerTts: container.querySelector('#set-servertss').checked,
    };
    speakText('Hello! Namaste! নমস্কাৰ! I am MYGPT AI, ready to talk in your preferred voice and language.', previewVoiceSettings);
  });
  container.querySelector('#btn-stop-voice').addEventListener('click', () => stopSpeaking());

  container.querySelector('#btn-save-server-url').addEventListener('click', () => {
    const url = container.querySelector('#set-server-url').value.trim();
    actions.setApiBase?.(url);
    toast(url ? 'Backend URL saved! Reloading config...' : 'Reset to default server origin.', 'success');
    actions.reloadConfig?.();
  });

  container.querySelector('#btn-save-gemini-key')?.addEventListener('click', () => {
    const key = container.querySelector('#set-gemini-key').value.trim();
    actions.setLocalKey?.(key);
    toast(key ? 'Personal Gemini key saved on this device!' : 'Key cleared.', 'success');
    actions.refreshModelStatus?.();
  });

  container.querySelector('#btn-clear-gemini-key')?.addEventListener('click', () => {
    container.querySelector('#set-gemini-key').value = '';
    actions.setLocalKey?.('');
    toast('Personal Gemini key removed from this device.', 'info');
    actions.refreshModelStatus?.();
  });

  container.querySelector('#btn-save-settings').addEventListener('click', async () => {
    const activeAccent = container.querySelector('.swatch.active')?.dataset.accent || 'cosmic';
    const payload = {
      theme: container.querySelector('#set-theme').value,
      accent: activeAccent,
      language: container.querySelector('#set-lang').value,
      notifications: container.querySelector('#set-notif').checked,
      saveHistory: container.querySelector('#set-savehist').checked,
      memoryEnabled: container.querySelector('#set-memenabled').checked,
      aiPreferences: {
        defaultModel: container.querySelector('#set-model').value,
        defaultPersonality: container.querySelector('#set-personality').value,
        responseStyle: container.querySelector('#set-style').value,
        creativity: Number(container.querySelector('#set-creativity').value),
        customInstructions: container.querySelector('#set-custom-inst').value.trim(),
      },
      voiceSettings: {
        gender: container.querySelector('#set-vgender').value,
        voiceURI: container.querySelector('#set-voice-uri').value,
        voiceName: container.querySelector('#set-voice-name').value,
        rate: Number(container.querySelector('#set-vrate').value),
        pitch: Number(container.querySelector('#set-vpitch').value),
        autoPlay: container.querySelector('#set-autoplay').checked,
        continuousMode: container.querySelector('#set-continuous').checked,
        useServerTts: container.querySelector('#set-servertss').checked,
      },
    };
    await actions.updateSettings(payload);
  });

  container.querySelector('#btn-clear-all-chats').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Clear All Conversations?',
      message: 'This permanently deletes all saved chats and messages.',
      confirmLabel: 'Clear All',
      danger: true,
    });
    if (!ok) return;
    await actions.clearAllChats();
    toast('Chat history cleared', 'success');
  });

  container.querySelector('#btn-about-app').addEventListener('click', () => {
    openModal({
      title: 'About MYGPT AI & Privacy Policy',
      bodyHtml: `
        <p><strong>MYGPT AI v1.1.0</strong> — Personal AI Assistant built with Node.js, Express, Firebase Auth/Firestore/Storage, Capacitor Android, and Google Gemini API.</p>
        <p><strong>Privacy Policy:</strong> In cloud mode, your data is scoped strictly to your Firebase user ID. In local/guest mode, data stays on your device with salted PBKDF2 password hashes.</p>
        <p><strong>Terms of Use:</strong> Do not submit sensitive credentials or illegal content. AI responses may contain mistakes — always verify critical facts and web citations.</p>
      `,
      footerButtons: [{ label: 'Close', className: 'btn-primary' }],
    });
  });
}

// ============================================================
// ADMIN DASHBOARD
// ============================================================
export async function renderAdminView(container) {
  container.innerHTML = `<div class="card"><div style="display:flex;gap:10px;align-items:center;"><div class="spinner"></div><span>Loading protected admin overview...</span></div></div>`;
  try {
    const data = await apiRequest('/api/admin/overview');
    const a = data.analytics;
    const h = data.systemHealth;
    const lim = data.adminConfig.limits;

    container.innerHTML = `
      <div class="page-header">
        <h1>🛡️ Admin Dashboard</h1>
        <p>Server-protected analytics, users, models, limits, error logs, and system health.</p>
      </div>
      <div class="grid-3" style="margin-bottom:14px;">
        <div class="stat-card"><div class="stat-label">Total Users</div><div class="stat-value">${a.totalUsers}</div></div>
        <div class="stat-card"><div class="stat-label">Conversations</div><div class="stat-value">${a.totalConversations}</div></div>
        <div class="stat-card"><div class="stat-label">Total Requests</div><div class="stat-value">${a.totalRequests.toLocaleString()}</div></div>
        <div class="stat-card"><div class="stat-label">Total Tokens</div><div class="stat-value">${a.totalTokens.toLocaleString()}</div></div>
        <div class="stat-card"><div class="stat-label">Images Generated</div><div class="stat-value">${a.totalImages}</div></div>
        <div class="stat-card"><div class="stat-label">Uptime / RAM</div><div class="stat-value" style="font-size:1.2rem;">${Math.floor(h.uptimeSec / 60)}m • ${h.memoryMb} MB</div></div>
      </div>

      <div class="card">
        <h3>System Health & Providers</h3>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <span class="badge ${h.providers.gemini ? 'badge-ok' : 'badge-warn'}">Gemini: ${h.providers.gemini ? 'Connected' : 'Missing Key'}</span>
          <span class="badge ${h.providers.openai ? 'badge-ok' : 'badge-warn'}">OpenAI: ${h.providers.openai ? 'Connected' : 'Optional'}</span>
          <span class="badge ${h.firebase.initialized ? 'badge-ok' : 'badge-err'}">Firebase: ${h.firebase.initialized ? 'Connected' : 'Offline'}</span>
          <span class="badge ${h.firebase.hasStorage ? 'badge-ok' : 'badge-warn'}">Storage: ${h.firebase.hasStorage ? 'Active' : 'Not set'}</span>
        </div>
      </div>

      <div class="card">
        <h3>Usage Limits & Feature Controls</h3>
        <div class="grid-3">
          <div class="field"><label>Free Daily Requests</label><input id="adm-req-free" type="number" class="input" value="${lim.dailyRequestsFree}"></div>
          <div class="field"><label>Free Daily Images</label><input id="adm-img-free" type="number" class="input" value="${lim.dailyImagesFree}"></div>
          <div class="field"><label>Pro Daily Requests</label><input id="adm-req-pro" type="number" class="input" value="${lim.dailyRequestsPro}"></div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:16px;margin:10px 0;">
          <label><input type="checkbox" id="adm-f-web" ${data.adminConfig.features.webSearch ? 'checked' : ''}> Web Search</label>
          <label><input type="checkbox" id="adm-f-img" ${data.adminConfig.features.imageGeneration ? 'checked' : ''}> Image Gen</label>
          <label><input type="checkbox" id="adm-f-doc" ${data.adminConfig.features.documentAssistant ? 'checked' : ''}> Documents</label>
          <label><input type="checkbox" id="adm-f-mem" ${data.adminConfig.features.memories ? 'checked' : ''}> Memories</label>
          <label><input type="checkbox" id="adm-f-signup" ${data.adminConfig.features.signupEnabled ? 'checked' : ''}> Signup Open</label>
        </div>
        <button type="button" id="adm-save-cfg" class="btn btn-primary btn-sm">Save Admin Config</button>
      </div>

      <div class="card">
        <h3>Users (${data.users.length})</h3>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Name</th><th>Email</th><th>Plan</th><th>Role</th><th>Action</th></tr></thead>
            <tbody>
              ${data.users
                .map(
                  (u) => `
                <tr>
                  <td>${escapeHtml(u.name)}</td>
                  <td>${escapeHtml(u.email)}</td>
                  <td><span class="badge ${u.plan === 'pro' ? 'badge-ok' : 'badge-info'}">${escapeHtml(u.plan)}</span></td>
                  <td>${escapeHtml(u.role)}</td>
                  <td>
                    <button type="button" class="btn btn-secondary btn-sm" data-adm-plan="${escapeHtml(u.userId)}" data-next="${u.plan === 'pro' ? 'free' : 'pro'}">
                      Set ${u.plan === 'pro' ? 'Free' : 'Pro'}
                    </button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3>Recent Error Logs (${data.errorLogs.length})</h3>
        ${
          data.errorLogs.length
            ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Time</th><th>Route</th><th>Code</th><th>Message</th></tr></thead><tbody>${data.errorLogs
                .map(
                  (e) =>
                    `<tr><td>${formatDate(e.timestamp)}</td><td>${escapeHtml(e.route)}</td><td>${escapeHtml(e.code)}</td><td>${escapeHtml(e.message)}</td></tr>`
                )
                .join('')}</tbody></table></div>`
            : `<p style="color:var(--text-muted);margin:0;">No errors logged.</p>`
        }
      </div>
    `;

    container.querySelector('#adm-save-cfg')?.addEventListener('click', async () => {
      await apiRequest('/api/admin/config', {
        method: 'PUT',
        body: {
          limits: {
            dailyRequestsFree: Number(container.querySelector('#adm-req-free').value),
            dailyImagesFree: Number(container.querySelector('#adm-img-free').value),
            dailyRequestsPro: Number(container.querySelector('#adm-req-pro').value),
          },
          features: {
            webSearch: container.querySelector('#adm-f-web').checked,
            imageGeneration: container.querySelector('#adm-f-img').checked,
            documentAssistant: container.querySelector('#adm-f-doc').checked,
            memories: container.querySelector('#adm-f-mem').checked,
            signupEnabled: container.querySelector('#adm-f-signup').checked,
          },
        },
      });
      toast('Admin configuration saved!', 'success');
    });

    container.querySelectorAll('[data-adm-plan]').forEach((b) =>
      b.addEventListener('click', async () => {
        await apiRequest(`/api/admin/users/${b.dataset.admPlan}`, {
          method: 'PATCH',
          body: { plan: b.dataset.next },
        });
        toast('User plan updated', 'success');
        renderAdminView(container);
      })
    );
  } catch (err) {
    container.innerHTML = `<div class="banner danger"><strong>Access Denied / Error:</strong> ${escapeHtml(err.message)}</div>`;
  }
}
