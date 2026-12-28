// MYGPT AI Frontend Orchestrator — Zero-Error Dual Auth (Firebase + Salted PBKDF2 Local/Guest Mode),
// All-Language Support, Any-Voice Conversation Mode, Streaming Chat & Standalone Android APK Support

import { apiRequest, setTokenProvider, streamChatRequest } from './api.js';
import {
  changeUserPassword,
  getIdToken,
  initFirebaseClient,
  isFirebaseReady,
  mapAuthError,
  resendVerification,
  sendPasswordReset,
  signInEmail,
  signInGoogle,
  signOutUser,
  signUpEmail,
  updateFirebaseDisplayName,
} from './auth.js';
import {
  getConfiguredApiBase,
  getLocalGeminiKey,
  getLocalSession,
  getLocalUserData,
  localChangePassword,
  localDeleteAccount,
  localGuestSignIn,
  localResetPassword,
  localSignIn,
  localSignOut,
  localSignUp,
  localUpdateProfile,
  saveLocalUserData,
  setConfiguredApiBase,
  setLocalGeminiKey,
} from './localStore.js';
import { applyTranslations, t } from './i18n.js';
import { setSafeMarkdown } from './markdown.js';
import { applyAccent, applyTheme, installDialogLightDismissFallback, promptDialog, toast } from './ui.js';
import {
  appendMessageBubble,
  createCitationsBox,
  renderAdminView,
  renderChatView,
  renderDocumentsView,
  renderHistoryView,
  renderHomeView,
  renderImagesView,
  renderMemoriesView,
  renderModelsView,
  renderProfileView,
  renderSettingsView,
  scrollChatToBottom,
  wireCodeCopyButtons,
} from './views.js';
import {
  getListeningState,
  listVoices,
  onVoicesUpdated,
  pauseOrResumeSpeaking,
  speakText,
  startListening,
  stopListening,
  stopSpeaking,
} from './voice.js';

const state = {
  config: null,
  user: null,
  settings: {
    theme: 'dark',
    accent: 'cosmic',
    language: 'auto',
    voiceSettings: {
      voiceURI: '',
      voiceName: 'Fola',
      rate: 1,
      pitch: 1,
      gender: 'any',
      lang: 'auto',
      autoPlay: false,
      continuousMode: false,
      useServerTts: false,
    },
    aiPreferences: {
      defaultModel: 'gemini-helium',
      defaultPersonality: 'normal',
      responseStyle: 'balanced',
      creativity: 0.7,
    },
  },
  limits: null,
  conversations: [],
  activeConversation: null,
  messages: [],
  activeView: 'home',
  activeModel: 'gemini-helium',
  activePersonality: 'normal',
  webSearchEnabled: false,
  pendingAttachments: [],
  streaming: false,
  streamAbort: null,
  lastPromptContext: null,
  voiceModeOpen: false,
  authModeKind: 'local', // 'firebase' | 'local'
};

let authMode = 'login';
let onboardingStep = 0;

setTokenProvider(() => (state.user?.isLocal ? Promise.resolve(null) : getIdToken()));

const $ = (id) => document.getElementById(id);

function isLocalUser() {
  return Boolean(state.user?.isLocal || !isFirebaseReady());
}

function persistLocalState() {
  if (!state.user?.userId || !state.user?.isLocal) return;
  const data = getLocalUserData(state.user.userId);
  data.settings = state.settings;
  data.conversations = state.conversations;
  if (state.activeConversation?.conversationId) {
    data.messagesByConv[state.activeConversation.conversationId] = state.messages;
  }
  saveLocalUserData(state.user.userId, data);
}

function showOverlay(id) {
  ['splash-screen', 'onboarding-screen', 'auth-screen'].forEach((sid) => {
    const el = $(sid);
    if (!el) return;
    if (sid === id) {
      el.classList.remove('hidden', 'fade-out');
    } else {
      el.classList.add('fade-out');
      setTimeout(() => el.classList.add('hidden'), 420);
    }
  });
}

function showAppShell() {
  ['splash-screen', 'onboarding-screen', 'auth-screen'].forEach((sid) => {
    const el = $(sid);
    if (!el) return;
    el.classList.add('fade-out');
    setTimeout(() => el.classList.add('hidden'), 420);
  });
  $('app-shell').classList.remove('hidden');
}

function setActiveNav(view) {
  document.querySelectorAll('[data-view]').forEach((el) => {
    el.classList.toggle('active', el.dataset.view === view);
  });
}

function navigate(view) {
  state.activeView = view;
  setActiveNav(view);
  closeMobileSidebar();

  const composer = $('composer-zone');
  composer.classList.toggle('hidden', !(view === 'home' || view === 'chat'));

  const inner = $('view-inner');
  const ctx = { state, actions };

  switch (view) {
    case 'home':
      renderHomeView(inner, ctx);
      break;
    case 'chat':
      renderChatView(inner, ctx);
      break;
    case 'images':
      renderImagesView(inner, ctx);
      break;
    case 'documents':
      renderDocumentsView(inner, ctx);
      break;
    case 'memories':
      renderMemoriesView(inner, ctx);
      break;
    case 'history':
      renderHistoryView(inner, ctx);
      break;
    case 'models':
      renderModelsView(inner, ctx);
      break;
    case 'profile':
      renderProfileView(inner, ctx);
      break;
    case 'settings':
      renderSettingsView(inner, ctx);
      break;
    case 'admin':
      renderAdminView(inner, ctx);
      break;
    default:
      renderHomeView(inner, ctx);
  }
  $('view-container').scrollTop = 0;
}

function openMobileSidebar() {
  $('sidebar').classList.add('open');
  $('sidebar-backdrop').classList.add('open');
}

function closeMobileSidebar() {
  $('sidebar').classList.remove('open');
  $('sidebar-backdrop').classList.remove('open');
}

function populateModelSelect() {
  const sel = $('topbar-model-select');
  const dot = $('model-status-dot');
  const chatModels = (state.config?.models || []).filter((m) => m.type === 'chat');
  if (!chatModels.length) {
    sel.innerHTML = `<option value="gemini-helium">Gemini Helium</option>`;
    dot.classList.add('warn');
    return;
  }
  sel.innerHTML = chatModels
    .map(
      (m) =>
        `<option value="${m.id}" ${m.id === state.activeModel ? 'selected' : ''}>${m.name}${m.available ? '' : ' (Key needed)'}</option>`
    )
    .join('');

  const cur = chatModels.find((m) => m.id === state.activeModel) || chatModels[0];
  if (cur) {
    state.activeModel = cur.id;
    dot.classList.toggle('warn', !cur.available);
  }
}

function populateVoicePickerOverlay() {
  const picker = $('voice-picker-select');
  if (!picker) return;
  const voices = listVoices();
  const currentUri = state.settings?.voiceSettings?.voiceURI || '';
  const opts = [`<option value="">🔊 Auto Best Voice</option>`];
  voices.forEach((v) => {
    const sel = v.voiceURI === currentUri ? 'selected' : '';
    opts.push(`<option value="${v.voiceURI.replace(/"/g, '&quot;')}" ${sel}>${v.name} (${v.lang})</option>`);
  });
  picker.innerHTML = opts.join('');
}

function refreshUserChrome() {
  const u = state.user;
  $('sidebar-user-name').textContent = u?.name || 'User';
  $('sidebar-user-email').textContent = u?.isGuest
    ? 'Local Guest Mode'
    : u?.isLocal
      ? `${u.email} (Local)`
      : u?.email || '';
  const avatar = $('sidebar-avatar');
  avatar.innerHTML = '';
  if (u?.profilePicture) {
    const img = document.createElement('img');
    img.src = u.profilePicture;
    img.alt = '';
    avatar.appendChild(img);
  } else {
    avatar.textContent = (u?.name || 'U')[0].toUpperCase();
  }
  $('nav-admin').classList.toggle('hidden', !u?.isAdmin);
  $('btn-verify-reminder').classList.toggle('hidden', !u || u.isLocal || Boolean(u.emailVerified));
  $('topbar-plan-label').textContent = u?.plan === 'pro' ? 'Pro Plan' : u?.isLocal ? 'Local Mode' : 'Free Plan';
}

function renderSidebarHistory() {
  const wrap = $('sidebar-history');
  const q = ($('sidebar-search-input').value || '').trim().toLowerCase();
  const list = state.conversations.filter((c) => !c.archived && (!q || (c.title || '').toLowerCase().includes(q)));
  wrap.innerHTML = '';

  if (!list.length) {
    const p = document.createElement('p');
    p.style.cssText = 'color:var(--text-muted);font-size:0.8rem;padding:8px 10px;margin:0;';
    p.textContent = q ? 'No matching chats' : 'No conversations yet';
    wrap.appendChild(p);
    return;
  }

  list.slice(0, 35).forEach((c) => {
    const item = document.createElement('div');
    item.className = `history-item${state.activeConversation?.conversationId === c.conversationId ? ' active' : ''}`;
    const titleSpan = document.createElement('span');
    titleSpan.className = 'history-item-title';
    titleSpan.textContent = `${c.pinned ? '📌 ' : ''}${c.title || 'New Chat'}`;
    titleSpan.addEventListener('click', () => openConversation(c.conversationId));

    const acts = document.createElement('div');
    acts.className = 'history-item-actions';
    const ren = document.createElement('button');
    ren.type = 'button';
    ren.title = 'Rename';
    ren.textContent = '✎';
    ren.addEventListener('click', async (e) => {
      e.stopPropagation();
      const val = await promptDialog({ title: 'Rename Chat', label: 'New title', defaultValue: c.title });
      if (val) renameConversation(c.conversationId, val);
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.title = 'Delete';
    del.textContent = '×';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteConversation(c.conversationId);
    });
    acts.append(ren, del);
    item.append(titleSpan, acts);
    wrap.appendChild(item);
  });
}

async function refreshConversations() {
  if (isLocalUser()) {
    const data = getLocalUserData(state.user.userId);
    state.conversations = (data.conversations || []).filter((c) => !c.archived);
    renderSidebarHistory();
    return;
  }
  try {
    const { conversations } = await apiRequest('/api/conversations?archived=false');
    state.conversations = conversations || [];
    renderSidebarHistory();
  } catch {}
}

async function openConversation(conversationId) {
  if (isLocalUser()) {
    const data = getLocalUserData(state.user.userId);
    const conv = (data.conversations || []).find((c) => c.conversationId === conversationId);
    if (!conv) return toast('Conversation not found.', 'error');
    state.activeConversation = conv;
    state.messages = data.messagesByConv?.[conversationId] || [];
    state.activePersonality = conv.personality || state.settings?.aiPreferences?.defaultPersonality || 'normal';
    renderSidebarHistory();
    navigate('chat');
    return;
  }
  try {
    const data = await apiRequest(`/api/conversations/${conversationId}`);
    state.activeConversation = data.conversation;
    state.messages = data.messages || [];
    state.activePersonality = data.conversation?.personality || state.settings?.aiPreferences?.defaultPersonality || 'normal';
    if (data.conversation?.model) state.activeModel = data.conversation.model;
    populateModelSelect();
    renderSidebarHistory();
    navigate('chat');
  } catch (err) {
    toast(err.message || 'Could not load conversation', 'error');
  }
}

function startNewChat() {
  if (state.streamAbort) {
    state.streamAbort.abort();
    state.streaming = false;
  }
  state.activeConversation = null;
  state.messages = [];
  renderSidebarHistory();
  navigate('chat');
  $('chat-input')?.focus();
}

async function renameConversation(id, title) {
  if (isLocalUser()) {
    const c = state.conversations.find((x) => x.conversationId === id);
    if (c) {
      c.title = title;
      c.updatedAt = new Date().toISOString();
      persistLocalState();
      renderSidebarHistory();
      if (state.activeConversation?.conversationId === id) {
        state.activeConversation = c;
        if (state.activeView === 'chat') navigate('chat');
      }
      toast('Renamed', 'success', 1500);
    }
    return;
  }
  try {
    const { conversation } = await apiRequest(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: { title },
    });
    if (state.activeConversation?.conversationId === id) {
      state.activeConversation = conversation;
      if (state.activeView === 'chat') navigate('chat');
    }
    await refreshConversations();
    toast('Renamed', 'success', 1500);
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function archiveConversation(id, archived) {
  if (isLocalUser()) {
    const data = getLocalUserData(state.user.userId);
    const c = (data.conversations || []).find((x) => x.conversationId === id);
    if (c) c.archived = archived;
    saveLocalUserData(state.user.userId, data);
    if (state.activeConversation?.conversationId === id && archived) {
      state.activeConversation = null;
      state.messages = [];
      navigate('home');
    }
    await refreshConversations();
    toast(archived ? 'Conversation archived' : 'Conversation restored', 'success');
    return;
  }
  try {
    await apiRequest(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: { archived },
    });
    if (state.activeConversation?.conversationId === id && archived) {
      state.activeConversation = null;
      state.messages = [];
      navigate('home');
    }
    await refreshConversations();
    toast(archived ? 'Conversation archived' : 'Conversation restored', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function deleteConversation(id) {
  if (isLocalUser()) {
    const data = getLocalUserData(state.user.userId);
    data.conversations = (data.conversations || []).filter((x) => x.conversationId !== id);
    delete data.messagesByConv[id];
    saveLocalUserData(state.user.userId, data);
    state.conversations = data.conversations.filter((c) => !c.archived);
    if (state.activeConversation?.conversationId === id) {
      state.activeConversation = null;
      state.messages = [];
      navigate('home');
    }
    renderSidebarHistory();
    toast('Conversation deleted', 'success');
    return;
  }
  try {
    await apiRequest(`/api/conversations/${id}`, { method: 'DELETE' });
    if (state.activeConversation?.conversationId === id) {
      state.activeConversation = null;
      state.messages = [];
      navigate('home');
    }
    await refreshConversations();
    toast('Conversation deleted', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function clearAllChats() {
  if (isLocalUser()) {
    const data = getLocalUserData(state.user.userId);
    data.conversations = [];
    data.messagesByConv = {};
    saveLocalUserData(state.user.userId, data);
  } else {
    await apiRequest('/api/conversations/all/clear', { method: 'DELETE' });
  }
  state.conversations = [];
  state.messages = [];
  state.activeConversation = null;
  renderSidebarHistory();
}

function setWebSearch(enabled) {
  state.webSearchEnabled = Boolean(enabled);
  $('btn-web-search-pill').classList.toggle('active', state.webSearchEnabled);
}

function renderAttachmentTray() {
  const tray = $('attachment-tray');
  tray.innerHTML = '';
  if (!state.pendingAttachments.length) {
    tray.classList.add('hidden');
    return;
  }
  tray.classList.remove('hidden');
  state.pendingAttachments.forEach((att, idx) => {
    const chip = document.createElement('div');
    chip.className = 'attachment-chip';
    if (att.kind === 'image' && att.base64Data) {
      const img = document.createElement('img');
      img.src = `data:${att.mimeType};base64,${att.base64Data}`;
      img.alt = '';
      chip.appendChild(img);
    }
    const label = document.createElement('span');
    label.textContent = att.name || att.kind;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.textContent = '×';
    rm.setAttribute('aria-label', 'Remove attachment');
    rm.addEventListener('click', () => {
      state.pendingAttachments.splice(idx, 1);
      renderAttachmentTray();
    });
    chip.append(label, rm);
    tray.appendChild(chip);
  });
}

function setStreamingUi(isStreaming) {
  state.streaming = isStreaming;
  const btn = $('btn-send');
  btn.classList.toggle('stop', isStreaming);
  $('send-icon').classList.toggle('hidden', isStreaming);
  $('stop-icon').classList.toggle('hidden', !isStreaming);
  btn.setAttribute('aria-label', isStreaming ? 'Stop generation' : 'Send message');
}

function getEffectiveVoiceSettings() {
  const base = state.settings?.voiceSettings || {};
  const overlayPicker = $('voice-picker-select');
  const overlayLang = $('voice-lang-select');
  return {
    ...base,
    voiceURI: state.voiceModeOpen && overlayPicker?.value ? overlayPicker.value : base.voiceURI || '',
    lang: state.voiceModeOpen && overlayLang?.value ? overlayLang.value : base.lang || state.settings?.language || 'auto',
  };
}

async function sendPrompt(textOverride = null, { editMessageId = null, regenerateFromMessageId = null, voiceReply = false, isRetry = false } = {}) {
  if (state.streaming) {
    state.streamAbort?.abort();
    return;
  }

  const input = $('chat-input');
  const text = textOverride !== null ? String(textOverride).trim() : input.value.trim();
  const attachments = [...state.pendingAttachments];

  if (!text && !attachments.length && !regenerateFromMessageId) return;

  if (textOverride === null) {
    input.value = '';
    input.style.height = 'auto';
  }
  state.pendingAttachments = [];
  renderAttachmentTray();

  if (state.activeView !== 'chat') {
    navigate('chat');
  }

  const streamEl = $('chat-stream');
  // Bug fix: remove previously errored assistant bubble on retry so it never duplicates
  if (isRetry && state.messages.length && state.messages[state.messages.length - 1]?.error) {
    state.messages.pop();
    streamEl?.lastElementChild?.remove();
  }

  if (!state.messages.length && streamEl) {
    streamEl.innerHTML = '';
  }

  const ctx = { state, actions };

  if (!regenerateFromMessageId && !editMessageId && !isRetry) {
    const userMsg = {
      messageId: `local_${Date.now()}`,
      role: 'user',
      content: text || `[Attached ${attachments.map((a) => a.name).join(', ')}]`,
      attachments: attachments.map((a) => ({ kind: a.kind, name: a.name })),
    };
    state.messages.push(userMsg);
    appendMessageBubble(streamEl, userMsg, ctx);
  }

  const assistantMsg = {
    role: 'assistant',
    content: '',
    citations: [],
    webSearchUsed: state.webSearchEnabled,
  };
  state.messages.push(assistantMsg);
  const { bubble, body } = appendMessageBubble(streamEl, assistantMsg, ctx, { streaming: true });
  scrollChatToBottom();

  state.lastPromptContext = { text, attachments, editMessageId, regenerateFromMessageId, voiceReply };
  state.streamAbort = new AbortController();
  setStreamingUi(true);

  if (voiceReply) {
    $('voice-status').textContent = 'Thinking...';
    $('voice-orb-stage').className = 'voice-orb-stage';
  }

  // If user is in Local/Guest mode without a configured backend server
  if (isLocalUser() && !state.config?.status?.geminiConfigured) {
    const personalKey = getLocalGeminiKey();
    if (personalKey) {
      try {
        const chosenModel = state.activeModel || 'gemini-helium';
        const recent = state.messages
          .slice(0, -1)
          .slice(-16)
          .filter((m) => !m.error && m.content)
          .map((m) => `[${m.role === 'assistant' ? 'ASSISTANT' : 'USER'}]: ${m.content}`)
          .join('\n\n');
        const langPref = state.settings?.language || 'auto';
        const pObj = (state.config?.personalities || []).find((p) => p.id === state.activePersonality);
        const sysInst = [
          `You are MYGPT AI acting as ${pObj?.name || 'Normal Assistant'}.`,
          langPref === 'auto'
            ? 'Automatically detect the user language (English, Hindi, Hinglish, Assamese, Bengali, Tamil, Telugu, Spanish, Arabic, etc.) and reply naturally in that same language.'
            : `Preferred language: ${langPref}. Match the user language if they switch.`,
          state.settings?.aiPreferences?.customInstructions || '',
        ]
          .filter(Boolean)
          .join('\n');

        const promptText = recent ? `Previous conversation:\n${recent}\n\n---\nUser message:\n${text}` : text;
        const body = {
          model: chosenModel,
          input: promptText,
          system_instruction: sysInst,
          generation_config: { temperature: Number(state.settings?.aiPreferences?.creativity ?? 0.7) },
          stream: false,
          store: false,
        };
        if (state.webSearchEnabled) body.tools = [{ type: 'google_search' }];

        const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': personalKey,
          },
          body: JSON.stringify(body),
          signal: state.streamAbort.signal,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data?.error?.message || `Gemini API error (${resp.status}). Check your key in Settings.`);
        }
        const steps = Array.isArray(data.steps) ? data.steps : [];
        let outText = data.output_text || '';
        const citations = [];
        for (const st of steps) {
          if (st.type === 'model_output' && Array.isArray(st.content)) {
            for (const c of st.content) {
              if (c.type === 'text' && !data.output_text) outText += c.text || '';
              if (Array.isArray(c.annotations)) {
                for (const ann of c.annotations) {
                  if (ann.type === 'url_citation' && ann.url) citations.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
        assistantMsg.content = outText || 'No response text returned.';
        assistantMsg.citations = citations;
        setSafeMarkdown(bubble, assistantMsg.content, false);
        wireCodeCopyButtons(bubble, assistantMsg.content);
        if (citations.length) {
          body.insertBefore?.(createCitationsBox(citations), body.querySelector('.msg-actions'));
        }
        if (voiceReply || state.settings?.voiceSettings?.autoPlay) {
          const vSettings = getEffectiveVoiceSettings();
          speakText(assistantMsg.content, vSettings, {
            onStart: () => {
              if (state.voiceModeOpen) {
                $('voice-status').textContent = 'Speaking...';
                $('voice-orb-stage').className = 'voice-orb-stage speaking';
              }
            },
            onEnd: () => {
              if (state.voiceModeOpen) {
                $('voice-status').textContent = 'Tap mic to speak';
                $('voice-orb-stage').className = 'voice-orb-stage';
                if (vSettings.continuousMode && state.voiceModeOpen) setTimeout(() => triggerVoiceListen(), 350);
              }
            },
          });
        }
      } catch (err) {
        if (err.name === 'AbortError') {
          setSafeMarkdown(bubble, '_Generation stopped._', false);
        } else {
          assistantMsg.error = true;
          assistantMsg.content = `⚠️ ${err.message}`;
          setSafeMarkdown(bubble, assistantMsg.content, false);
          toast(err.message, 'error');
        }
      } finally {
        setStreamingUi(false);
        state.streamAbort = null;
        if (!state.activeConversation) {
          state.activeConversation = {
            conversationId: `local_conv_${Date.now()}`,
            title: text.slice(0, 48) || 'New Chat',
            archived: false,
            updatedAt: new Date().toISOString(),
          };
          state.conversations.unshift(state.activeConversation);
        }
        persistLocalState();
        renderSidebarHistory();
        scrollChatToBottom();
      }
      return;
    }

    setStreamingUi(false);
    assistantMsg.error = true;
    assistantMsg.content =
      'AI Backend not connected yet. To get **real AI replies in any language**, open **Settings → AI & Server Connection** and either connect your MYGPT AI HTTPS server URL **or** save your own personal Gemini API key on this device.';
    setSafeMarkdown(bubble, assistantMsg.content, false);
    if (voiceReply) {
      speakText(
        'Please open Settings to connect your MYGPT AI server or add your personal Gemini API key.',
        getEffectiveVoiceSettings(),
        {
          onStart: () => {
            $('voice-status').textContent = 'Speaking...';
            $('voice-orb-stage').className = 'voice-orb-stage speaking';
          },
          onEnd: () => {
            $('voice-status').textContent = 'Tap mic to speak';
            $('voice-orb-stage').className = 'voice-orb-stage';
          },
        }
      );
    }
    if (!state.activeConversation) {
      state.activeConversation = {
        conversationId: `local_conv_${Date.now()}`,
        title: text.slice(0, 48) || 'New Chat',
        archived: false,
        updatedAt: new Date().toISOString(),
      };
      state.conversations.unshift(state.activeConversation);
    }
    persistLocalState();
    renderSidebarHistory();
    return;
  }

  try {
    await streamChatRequest(
      {
        conversationId: state.activeConversation?.conversationId || null,
        message: text,
        model: state.activeModel,
        personality: state.activePersonality,
        language: state.settings?.language || 'auto',
        webSearch: state.webSearchEnabled,
        attachments,
        editMessageId: editMessageId || undefined,
        regenerateFromMessageId: regenerateFromMessageId || undefined,
      },
      {
        conversation: (c) => {
          state.activeConversation = {
            ...(state.activeConversation || {}),
            conversationId: c.conversationId,
            title: c.title,
          };
          refreshConversations();
        },
        title: ({ title }) => {
          if (state.activeConversation) state.activeConversation.title = title;
          refreshConversations();
        },
        search: ({ queries }) => {
          if (voiceReply) $('voice-status').textContent = 'Searching the web...';
          bubble.textContent = `🔍 Searching web: ${(queries || []).join(', ')}...`;
        },
        delta: ({ text: chunk }) => {
          assistantMsg.content += chunk;
          setSafeMarkdown(bubble, assistantMsg.content, true);
          scrollChatToBottom();
          if (voiceReply) {
            $('voice-transcript').textContent = assistantMsg.content.slice(-240);
          }
        },
        done: (meta) => {
          assistantMsg.messageId = meta.messageId;
          assistantMsg.citations = meta.citations || [];
          assistantMsg.webSearchUsed = Boolean(meta.webSearchUsed);
          setSafeMarkdown(bubble, assistantMsg.content, false);
          wireCodeCopyButtons(bubble, assistantMsg.content);
          if (assistantMsg.citations.length) {
            body.insertBefore(createCitationsBox(assistantMsg.citations), body.querySelector('.msg-actions'));
          }
          const oldActs = body.querySelector('.msg-actions');
          if (oldActs) oldActs.remove();
          const tmp = document.createElement('div');
          const { body: freshBody } = appendMessageBubble(tmp, assistantMsg, ctx, { streaming: false });
          const newActs = freshBody.querySelector('.msg-actions');
          if (newActs) body.appendChild(newActs);

          if (voiceReply || state.settings?.voiceSettings?.autoPlay) {
            const vSettings = getEffectiveVoiceSettings();
            speakText(assistantMsg.content, vSettings, {
              onStart: () => {
                if (state.voiceModeOpen) {
                  $('voice-status').textContent = 'Speaking...';
                  $('voice-orb-stage').className = 'voice-orb-stage speaking';
                }
              },
              onEnd: () => {
                if (state.voiceModeOpen) {
                  $('voice-status').textContent = 'Tap mic to speak';
                  $('voice-orb-stage').className = 'voice-orb-stage';
                  if (vSettings.continuousMode && state.voiceModeOpen) {
                    setTimeout(() => triggerVoiceListen(), 350);
                  }
                }
              },
            });
          }
          scrollChatToBottom();
        },
        error: ({ error }) => {
          assistantMsg.error = true;
          assistantMsg.content = `⚠️ ${error}`;
          setSafeMarkdown(bubble, assistantMsg.content, false);
          toast(error, 'error');
        },
      },
      state.streamAbort.signal
    );
  } catch (err) {
    if (err.name === 'AbortError') {
      setSafeMarkdown(bubble, assistantMsg.content || '_Generation stopped._', false);
    } else {
      assistantMsg.error = true;
      assistantMsg.content = `⚠️ ${err.message}`;
      setSafeMarkdown(bubble, assistantMsg.content, false);
      toast(err.message, 'error');
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-secondary btn-sm';
      retry.style.marginTop = '8px';
      retry.textContent = '🔁 Retry';
      retry.addEventListener('click', () => retryLastMessage());
      body.appendChild(retry);
    }
  } finally {
    setStreamingUi(false);
    state.streamAbort = null;
  }
}

function retryLastMessage() {
  if (!state.lastPromptContext) return;
  const { text, attachments } = state.lastPromptContext;
  state.pendingAttachments = attachments || [];
  sendPrompt(text, { isRetry: true });
}

async function editAndResend(userMsg) {
  const updated = await promptDialog({
    title: 'Edit Prompt',
    label: 'Update your message',
    defaultValue: userMsg.content,
  });
  if (!updated) return;
  const idx = state.messages.indexOf(userMsg);
  if (idx !== -1) state.messages = state.messages.slice(0, idx);
  userMsg.content = updated;
  state.messages.push(userMsg);
  renderChatView($('view-inner'), { state, actions });
  sendPrompt(updated, { editMessageId: userMsg.messageId });
}

function regenerateFromMessage(assistantMsg) {
  const idx = state.messages.indexOf(assistantMsg);
  if (idx > 0) {
    const prevUser = state.messages[idx - 1];
    state.messages = state.messages.slice(0, idx);
    renderChatView($('view-inner'), { state, actions });
    sendPrompt(prevUser.content, { regenerateFromMessageId: assistantMsg.messageId });
  }
}

async function updateSettings(patch) {
  const merged = {
    ...state.settings,
    ...patch,
    voiceSettings: { ...(state.settings.voiceSettings || {}), ...(patch.voiceSettings || {}) },
    aiPreferences: { ...(state.settings.aiPreferences || {}), ...(patch.aiPreferences || {}) },
  };
  if (isLocalUser()) {
    state.settings = merged;
    persistLocalState();
  } else {
    try {
      const { settings } = await apiRequest('/api/settings', { method: 'PUT', body: patch });
      state.settings = settings;
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
  }
  applyTheme(state.settings.theme);
  applyAccent(state.settings.accent);
  const uiLang = ['en', 'hi', 'as'].includes(state.settings.language) ? state.settings.language : 'en';
  applyTranslations(uiLang);
  if (state.settings.aiPreferences?.defaultModel) {
    state.activeModel = state.settings.aiPreferences.defaultModel;
    populateModelSelect();
  }
  if (state.settings.aiPreferences?.defaultPersonality) {
    state.activePersonality = state.settings.aiPreferences.defaultPersonality;
  }
  toast('Settings saved!', 'success');
}

async function updateProfile({ name, profilePicture }) {
  if (isLocalUser()) {
    state.user = localUpdateProfile(state.user.userId, { name, profilePicture });
  } else {
    const { profile } = await apiRequest('/api/settings/profile', {
      method: 'PATCH',
      body: { name, profilePicture },
    });
    await updateFirebaseDisplayName(name).catch(() => {});
    state.user = { ...state.user, ...profile };
  }
  refreshUserChrome();
}

async function changePassword(currentPassword, newPassword) {
  if (isLocalUser()) {
    await localChangePassword(state.user.userId, currentPassword, newPassword);
  } else {
    await changeUserPassword(currentPassword, newPassword);
  }
}

async function logout() {
  if (state.user?.isLocal) localSignOut();
  if (isFirebaseReady()) await signOutUser().catch(() => {});
  state.user = null;
  state.conversations = [];
  state.messages = [];
  state.activeConversation = null;
  $('app-shell').classList.add('hidden');
  showOverlay('auth-screen');
  toast('Signed out', 'info');
}

async function deleteAccount() {
  if (state.user?.isLocal) {
    localDeleteAccount(state.user.userId);
    state.user = null;
    $('app-shell').classList.add('hidden');
    showOverlay('auth-screen');
    return;
  }
  await apiRequest('/api/auth/account', { method: 'DELETE' });
  await signOutUser();
}

// VOICE CONVERSATION MODE
function openVoiceMode() {
  state.voiceModeOpen = true;
  $('voice-overlay').classList.remove('hidden');
  populateVoicePickerOverlay();
  const preferredLang = state.settings?.language || 'auto';
  const matchOpt = [...$('voice-lang-select').options].find(
    (o) => o.value === preferredLang || o.value.startsWith(`${preferredLang}-`)
  );
  if (matchOpt) $('voice-lang-select').value = matchOpt.value;
  triggerVoiceListen();
}

function closeVoiceMode() {
  state.voiceModeOpen = false;
  stopListening();
  stopSpeaking();
  $('voice-overlay').classList.add('hidden');
  $('voice-orb-stage').className = 'voice-orb-stage';
}

function triggerVoiceListen() {
  if (getListeningState()) {
    stopListening();
    return;
  }
  const lang = $('voice-lang-select').value || 'auto';
  startListening({
    lang,
    onStateChange: (st) => {
      $('voice-orb-stage').className = st === 'listening' ? 'voice-orb-stage listening' : 'voice-orb-stage';
      $('voice-mic-btn').classList.toggle('active', st === 'listening');
      $('voice-status').textContent = st === 'listening' ? "I'm listening" : 'Tap mic to speak';
    },
    onResult: (txt) => {
      $('voice-transcript').textContent = txt || '...';
    },
    onFinal: (finalText) => {
      $('voice-transcript').textContent = finalText;
      sendPrompt(finalText, { voiceReply: true });
    },
    onError: (err) => {
      toast(err, 'warning');
      $('voice-status').textContent = 'Tap mic to speak';
    },
  });
}

// FILE UPLOADS FROM COMPOSER
async function handleImageUpload(file) {
  if (!file) return;
  try {
    const fd = new FormData();
    fd.append('file', file);
    const { image } = await apiRequest('/api/documents/validate-image', { method: 'POST', body: fd });
    state.pendingAttachments.push(image);
    renderAttachmentTray();
    toast(`Image attached: ${image.name}`, 'success', 2000);
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function handleDocUpload(file) {
  if (!file) return;
  try {
    toast(`Parsing ${file.name}...`, 'info', 2000);
    const fd = new FormData();
    fd.append('file', file);
    const { document: doc } = await apiRequest('/api/documents/parse', { method: 'POST', body: fd });
    state.pendingAttachments.push({
      kind: doc.kind,
      name: doc.name,
      mimeType: doc.mimeType,
      textContent: doc.textContent,
      base64Data: doc.base64Data,
      size: doc.size,
    });
    renderAttachmentTray();
    toast(`Document ready: ${doc.name} (${doc.wordCount} words)`, 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function refreshModelStatus() {
  const hasKey = Boolean(getLocalGeminiKey());
  if (state.config?.models) {
    state.config.models = state.config.models.map((m) =>
      m.provider === 'google' ? { ...m, available: hasKey || Boolean(state.config.status?.geminiConfigured) } : m
    );
  }
  populateModelSelect();
}

async function reloadConfig() {
  try {
    const cfg = await apiRequest('/api/config');
    if (cfg && Array.isArray(cfg.models) && Array.isArray(cfg.personalities)) {
      state.config = cfg;
    }
    refreshModelStatus();
    if (state.activeView === 'settings') navigate('settings');
  } catch {
    refreshModelStatus();
  }
}

const actions = {
  navigate,
  sendPrompt,
  openConversation,
  startNewChat,
  renameConversation,
  archiveConversation,
  deleteConversation,
  refreshConversations,
  renderSidebarHistory,
  clearAllChats,
  refreshUserChrome,
  updateSettings,
  updateProfile,
  changePassword,
  logout,
  deleteAccount,
  setWebSearch,
  openVoiceMode,
  editAndResend,
  regenerateFromMessage,
  retryLastMessage,
  getApiBase: getConfiguredApiBase,
  setApiBase: setConfiguredApiBase,
  getLocalKey: getLocalGeminiKey,
  setLocalKey: setLocalGeminiKey,
  refreshModelStatus,
  reloadConfig,
};

function enterLocalSession(localUser) {
  state.user = localUser;
  const data = getLocalUserData(localUser.userId);
  state.settings = data.settings || state.settings;
  state.conversations = (data.conversations || []).filter((c) => !c.archived);
  applyTheme(state.settings.theme);
  applyAccent(state.settings.accent);
  const uiLang = ['en', 'hi', 'as'].includes(state.settings.language) ? state.settings.language : 'en';
  applyTranslations(uiLang);
  populateModelSelect();
  refreshUserChrome();
  renderSidebarHistory();
  showAppShell();
  navigate('home');
}

function setOnboardingStep(step) {
  onboardingStep = Math.max(0, Math.min(2, step));
  document.querySelectorAll('.onboarding-slide').forEach((s) => {
    s.classList.toggle('active', Number(s.dataset.step) === onboardingStep);
  });
  document.querySelectorAll('.onboarding-dot').forEach((d) => {
    d.classList.toggle('active', Number(d.dataset.dot) === onboardingStep);
  });
  $('onboarding-back').classList.toggle('hidden', onboardingStep === 0);
  $('onboarding-next').textContent =
    onboardingStep === 2 ? t('get_started', state.settings.language) : t('next', state.settings.language);
}

function finishOnboarding() {
  try { localStorage.setItem('mygpt_onboarded', '1'); } catch {}
  showOverlay('auth-screen');
}

function setAuthMode(mode) {
  authMode = mode;
  $('tab-login').classList.toggle('active', mode === 'login');
  $('tab-login').setAttribute('aria-selected', String(mode === 'login'));
  $('tab-signup').classList.toggle('active', mode === 'signup');
  $('tab-signup').setAttribute('aria-selected', String(mode === 'signup'));
  $('field-name').classList.toggle('hidden', mode !== 'signup');
  $('auth-submit-label').textContent = mode === 'signup' ? t('signup', state.settings.language) : t('login', state.settings.language);
  $('auth-error-banner').classList.add('hidden');
  $('auth-info-banner').classList.add('hidden');
}

function wireEvents() {
  installDialogLightDismissFallback();

  // Keep voice picker synced as soon as device voices finish loading
  onVoicesUpdated(() => {
    populateVoicePickerOverlay();
    const sel = document.getElementById('set-voice-uri');
    if (sel) {
      const voices = listVoices();
      const cur = state.settings?.voiceSettings?.voiceURI || '';
      sel.innerHTML =
        `<option value="">Auto-select best voice</option>` +
        voices.map((v) => `<option value="${v.voiceURI.replace(/"/g, '&quot;')}" ${v.voiceURI === cur ? 'selected' : ''}>${v.name} (${v.lang})</option>`).join('');
    }
  });

  // Onboarding
  $('onboarding-skip').addEventListener('click', finishOnboarding);
  $('onboarding-back').addEventListener('click', () => setOnboardingStep(onboardingStep - 1));
  $('onboarding-next').addEventListener('click', () => {
    if (onboardingStep < 2) setOnboardingStep(onboardingStep + 1);
    else finishOnboarding();
  });
  $('btn-replay-onboarding').addEventListener('click', () => {
    setOnboardingStep(0);
    showOverlay('onboarding-screen');
  });

  // Auth tabs
  $('tab-login').addEventListener('click', () => setAuthMode('login'));
  $('tab-signup').addEventListener('click', () => setAuthMode('signup'));

  // Zero-error Email/Password submit (Firebase when configured, secure salted PBKDF2 local auth otherwise!)
  $('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('auth-error-banner');
    const infoEl = $('auth-info-banner');
    errEl.classList.add('hidden');
    infoEl.classList.add('hidden');

    const email = $('auth-email').value.trim();
    const password = $('auth-password').value;
    const name = $('auth-name').value.trim();

    if (!email || !email.includes('@')) {
      errEl.textContent = 'Please enter a valid email address.';
      errEl.classList.remove('hidden');
      return;
    }
    if (password.length < 6) {
      errEl.textContent = 'Password must be at least 6 characters long.';
      errEl.classList.remove('hidden');
      return;
    }

    const submitBtn = $('auth-submit');
    submitBtn.disabled = true;
    try {
      if (isFirebaseReady()) {
        if (authMode === 'signup') {
          await signUpEmail(name || email.split('@')[0], email, password);
          toast('Account created! Verification email sent.', 'success');
        } else {
          await signInEmail(email, password);
        }
      } else {
        // Seamless salted PBKDF2 Local Account mode — ZERO Firebase setup error!
        const user =
          authMode === 'signup'
            ? await localSignUp(name || email.split('@')[0], email, password)
            : await localSignIn(email, password);
        toast(authMode === 'signup' ? 'Account created on this device!' : `Welcome back, ${user.name}!`, 'success');
        enterLocalSession(user);
      }
    } catch (err) {
      errEl.textContent = isFirebaseReady() ? mapAuthError(err) : err.message;
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
    }
  });

  $('btn-forgot-pw').addEventListener('click', async () => {
    const email = $('auth-email').value.trim();
    if (!email) return toast('Enter your email address above first.', 'warning');
    if (isFirebaseReady()) {
      try {
        await sendPasswordReset(email);
        const info = $('auth-info-banner');
        info.textContent = `Password reset link sent to ${email}.`;
        info.classList.remove('hidden');
      } catch (err) {
        toast(mapAuthError(err), 'error');
      }
    } else {
      const nextPw = await promptDialog({
        title: 'Reset Local Password',
        label: `New password (6+ chars) for ${email}`,
        placeholder: 'Enter new password',
      });
      if (!nextPw) return;
      try {
        await localResetPassword(email, nextPw);
        toast('Password updated! You can now log in.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });

  $('btn-google-login').addEventListener('click', async () => {
    if (!isFirebaseReady()) {
      toast('Using Local Mode — signing you in instantly as Guest!', 'info');
      enterLocalSession(localGuestSignIn());
      return;
    }
    try {
      await signInGoogle();
    } catch (err) {
      toast(mapAuthError(err), 'error');
    }
  });

  $('btn-guest-login')?.addEventListener('click', () => {
    const guest = localGuestSignIn();
    toast('Welcome to MYGPT AI!', 'success', 2000);
    enterLocalSession(guest);
  });

  // Navigation
  document.querySelectorAll('[data-view]').forEach((btn) =>
    btn.addEventListener('click', () => navigate(btn.dataset.view))
  );
  $('btn-new-chat').addEventListener('click', startNewChat);
  $('btn-topbar-new-chat')?.addEventListener('click', startNewChat);
  $('sidebar-profile-btn').addEventListener('click', () => navigate('profile'));
  $('btn-topbar-plan').addEventListener('click', () => navigate('profile'));
  $('menu-btn').addEventListener('click', openMobileSidebar);
  $('sidebar-close').addEventListener('click', closeMobileSidebar);
  $('sidebar-backdrop').addEventListener('click', closeMobileSidebar);
  $('sidebar-search-input').addEventListener('input', renderSidebarHistory);

  $('btn-verify-reminder').addEventListener('click', async () => {
    try {
      await resendVerification();
      toast('Verification email sent! Check your inbox.', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  });

  $('topbar-model-select').addEventListener('change', (e) => {
    state.activeModel = e.target.value;
    populateModelSelect();
    if (state.activeConversation && !isLocalUser()) {
      apiRequest(`/api/conversations/${state.activeConversation.conversationId}`, {
        method: 'PATCH',
        body: { model: state.activeModel },
      }).catch(() => {});
    }
  });

  // Composer
  const chatInput = $('chat-input');
  chatInput.addEventListener('input', () => {
    chatInput.style.height = 'auto';
    chatInput.style.height = `${Math.min(150, chatInput.scrollHeight)}px`;
  });
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt();
    }
  });
  $('btn-send').addEventListener('click', () => sendPrompt());
  $('btn-web-search-pill').addEventListener('click', () => setWebSearch(!state.webSearchEnabled));

  // Attach menu
  const attachMenu = $('attach-menu');
  $('btn-attach').addEventListener('click', (e) => {
    e.stopPropagation();
    attachMenu.classList.toggle('hidden');
  });
  document.addEventListener('click', (e) => {
    if (!attachMenu.contains(e.target) && e.target !== $('btn-attach')) {
      attachMenu.classList.add('hidden');
    }
  });
  $('attach-image-btn').addEventListener('click', () => {
    attachMenu.classList.add('hidden');
    $('input-image-file').click();
  });
  $('attach-camera-btn').addEventListener('click', () => {
    attachMenu.classList.add('hidden');
    $('input-camera-file').click();
  });
  $('attach-doc-btn').addEventListener('click', () => {
    attachMenu.classList.add('hidden');
    $('input-doc-file').click();
  });
  $('attach-search-btn').addEventListener('click', () => {
    attachMenu.classList.add('hidden');
    setWebSearch(!state.webSearchEnabled);
    toast(`Web search ${state.webSearchEnabled ? 'enabled' : 'disabled'}`, 'info', 1600);
  });

  $('input-image-file').addEventListener('change', (e) => {
    handleImageUpload(e.target.files?.[0]);
    e.target.value = '';
  });
  $('input-camera-file').addEventListener('change', (e) => {
    handleImageUpload(e.target.files?.[0]);
    e.target.value = '';
  });
  $('input-doc-file').addEventListener('change', (e) => {
    handleDocUpload(e.target.files?.[0]);
    e.target.value = '';
  });

  // Inline composer mic
  $('btn-composer-mic').addEventListener('click', () => {
    if (getListeningState()) {
      stopListening();
      return;
    }
    startListening({
      lang: state.settings?.language || 'auto',
      onResult: (txt) => {
        chatInput.value = txt;
      },
      onError: (err) => toast(err, 'warning'),
      onStateChange: (st) => {
        $('btn-composer-mic').style.color = st === 'listening' ? 'var(--accent-1)' : '';
      },
    });
  });

  // Voice overlay
  $('btn-open-voice').addEventListener('click', openVoiceMode);
  $('bnav-voice').addEventListener('click', openVoiceMode);
  $('voice-close-top').addEventListener('click', closeVoiceMode);
  $('voice-stop-btn').addEventListener('click', closeVoiceMode);
  $('voice-mic-btn').addEventListener('click', triggerVoiceListen);
  $('voice-pause-btn').addEventListener('click', pauseOrResumeSpeaking);
  $('voice-picker-select')?.addEventListener('change', (e) => {
    state.settings.voiceSettings = { ...(state.settings.voiceSettings || {}), voiceURI: e.target.value };
    persistLocalState();
  });

  $('modal-close-btn').addEventListener('click', () => $('app-modal').close());

  window.addEventListener('storage', (e) => {
    if (e.key === 'mygpt_color_scheme') applyTheme(e.newValue || 'system');
  });
}

async function bootstrap() {
  wireEvents();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  try {
    const cfg = await apiRequest('/api/config');
    if (cfg && Array.isArray(cfg.models) && cfg.models.length && Array.isArray(cfg.personalities) && cfg.personalities.length) {
      state.config = cfg;
    } else {
      throw new Error('Invalid config shape');
    }
  } catch {
    const hasLocalKey = Boolean(getLocalGeminiKey());
    // Full offline / standalone APK catalog so dropdowns are NEVER empty!
    state.config = {
      appName: 'MYGPT AI',
      status: { geminiConfigured: false, firebaseConfigured: false },
      models: [
        { id: 'gemini-helium', name: 'Gemini Helium', provider: 'google', type: 'chat', available: hasLocalKey, contextWindow: '1M tokens', capabilities: ['chat', 'streaming', 'vision', 'web_search', 'multilingual'], description: 'Fast, token-efficient flagship model for everyday chat, coding, vision & docs.' },
        { id: 'gemini-4-neon', name: 'Gemini 4 Neon', provider: 'google', type: 'chat', available: hasLocalKey, contextWindow: '1M tokens', capabilities: ['chat', 'streaming', 'vision', 'web_search', 'multilingual'], description: 'Frontier intelligence with rapid end-to-end reasoning.' },
        { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', provider: 'google', type: 'chat', available: hasLocalKey, contextWindow: '1M tokens', capabilities: ['chat', 'streaming', 'vision', 'web_search', 'multilingual'], description: 'Strongest frontier reasoning model for complex work.' },
        { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', provider: 'google', type: 'chat', available: hasLocalKey, contextWindow: '1M tokens', capabilities: ['chat', 'streaming', 'multilingual'], description: 'Ultra-fast lightweight model for quick replies and summaries.' },
      ],
      personalities: [
        { id: 'normal', name: 'Normal Assistant', description: 'Balanced, clear and helpful across everyday tasks.' },
        { id: 'friendly', name: 'Friendly Assistant', description: 'Warm, encouraging and conversational.' },
        { id: 'professional', name: 'Professional Assistant', description: 'Executive, concise and structured.' },
        { id: 'teacher', name: 'Teacher', description: 'Explains step by step with simple examples.' },
        { id: 'coding', name: 'Coding Expert', description: 'Senior engineer for clean, secure code.' },
        { id: 'creative', name: 'Creative Writer', description: 'Imaginative storytelling and copywriting.' },
        { id: 'research', name: 'Research Assistant', description: 'Analytical researcher with citations.' },
      ],
      imageStyles: [],
      aspectRatios: ['1:1', '16:9', '9:16', '4:3', '3:4'],
    };
  }
  refreshModelStatus();

  const fbWeb = state.config?.firebaseWebConfig;
  const authBanner = $('auth-config-banner');
  if (!state.config?.status?.firebaseConfigured) {
    authBanner.classList.remove('hidden', 'warning');
    authBanner.classList.add('info');
    authBanner.textContent =
      'Instant Local Mode active — Sign Up, Log In, or tap Continue as Guest with zero errors. Connect Firebase / Gemini backend anytime in Settings.';
  }

  const minSplash = new Promise((r) => setTimeout(r, 950));
  let authResolved = false;

  const handleAuth = async (fbUser) => {
    await minSplash;
    if (!fbUser) {
      // Check existing local session first
      const existingLocal = getLocalSession();
      if (existingLocal && !isFirebaseReady()) {
        enterLocalSession(existingLocal);
        authResolved = true;
        return;
      }

      state.user = null;
      $('app-shell').classList.add('hidden');
      const onboarded = (() => {
        try { return localStorage.getItem('mygpt_onboarded') === '1'; } catch { return false; }
      })();
      if (!onboarded && !authResolved) {
        setOnboardingStep(0);
        showOverlay('onboarding-screen');
      } else {
        showOverlay('auth-screen');
      }
      authResolved = true;
      return;
    }

    authResolved = true;
    try {
      const session = await apiRequest('/api/auth/session', { method: 'POST' });
      state.user = session.user;
      state.settings = session.settings || state.settings;
      state.limits = session.limits;
      applyTheme(state.settings.theme);
      applyAccent(state.settings.accent);
      const uiLang = ['en', 'hi', 'as'].includes(state.settings.language) ? state.settings.language : 'en';
      applyTranslations(uiLang);
      state.activeModel = state.settings.aiPreferences?.defaultModel || state.config?.models?.[0]?.id || 'gemini-helium';
      state.activePersonality = state.settings.aiPreferences?.defaultPersonality || 'normal';
      populateModelSelect();
      refreshUserChrome();
      await refreshConversations();
      showAppShell();
      navigate('home');
    } catch (err) {
      toast(err.message || 'Failed to sync session with server.', 'error');
      showOverlay('auth-screen');
      const e = $('auth-error-banner');
      e.textContent = err.message;
      e.classList.remove('hidden');
    }
  };

  await initFirebaseClient(fbWeb, handleAuth);
}

bootstrap();
