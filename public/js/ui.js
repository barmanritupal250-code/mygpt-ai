// UI helpers: Toasts, native <dialog> modals, Theme & Accent switcher, Confirmation prompts

import { escapeHtml } from './markdown.js';

export function toast(message, type = 'info', durationMs = 3600) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'all 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, durationMs);
}

export function applyTheme(theme = 'dark') {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    if (theme === 'system') {
      meta.content = 'light dark';
      try { localStorage.removeItem('mygpt_color_scheme'); } catch {}
    } else {
      meta.content = theme === 'light' ? 'light' : 'dark';
      try { localStorage.setItem('mygpt_color_scheme', meta.content); } catch {}
    }
  }
}

export function applyAccent(accent = 'cosmic') {
  document.documentElement.setAttribute('data-accent', accent);
  try { localStorage.setItem('mygpt_accent', accent); } catch {}
}

export function openModal({ title, bodyEl, bodyHtml, footerButtons = [], large = false }) {
  const dialog = document.getElementById('app-modal');
  const titleEl = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const footer = document.getElementById('modal-footer');
  if (!dialog) return;

  dialog.classList.toggle('modal-lg', Boolean(large));
  titleEl.textContent = title || 'Dialog';
  body.innerHTML = '';
  if (bodyEl) body.appendChild(bodyEl);
  else if (bodyHtml) {
    if (typeof body.setHTML === 'function') body.setHTML(bodyHtml);
    else body.innerHTML = bodyHtml;
  }

  footer.innerHTML = '';
  footerButtons.forEach((btnCfg) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${btnCfg.className || 'btn-secondary'}`;
    b.textContent = btnCfg.label;
    if (btnCfg.autofocus) b.autofocus = true;
    b.addEventListener('click', () => {
      const keepOpen = btnCfg.onClick?.(dialog);
      if (keepOpen !== true) dialog.close();
    });
    footer.appendChild(b);
  });

  if (!dialog.open) dialog.showModal();
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let resolved = false;
    const dialog = document.getElementById('app-modal');
    const finish = (val) => {
      if (!resolved) {
        resolved = true;
        resolve(val);
      }
    };
    const onClose = () => {
      dialog.removeEventListener('close', onClose);
      finish(false);
    };
    dialog.addEventListener('close', onClose);

    openModal({
      title,
      bodyHtml: `<p style="margin:0;line-height:1.55;color:var(--text-secondary);">${escapeHtml(message)}</p>`,
      footerButtons: [
        { label: 'Cancel', className: 'btn-secondary', autofocus: danger, onClick: () => finish(false) },
        { label: confirmLabel, className: danger ? 'btn-danger' : 'btn-primary', onClick: () => finish(true) },
      ],
    });
  });
}

export function promptDialog({ title, label, defaultValue = '', placeholder = '' }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const lbl = document.createElement('label');
    lbl.textContent = label;
    const input = document.createElement('input');
    input.className = 'input';
    input.type = 'text';
    input.value = defaultValue;
    input.placeholder = placeholder;
    input.autofocus = true;
    wrap.append(lbl, input);

    let done = false;
    const finish = (v) => {
      if (!done) {
        done = true;
        resolve(v);
      }
    };
    const dialog = document.getElementById('app-modal');
    const onClose = () => {
      dialog.removeEventListener('close', onClose);
      finish(null);
    };
    dialog.addEventListener('close', onClose);

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(input.value.trim());
        dialog.close();
      }
    });

    openModal({
      title,
      bodyEl: wrap,
      footerButtons: [
        { label: 'Cancel', className: 'btn-secondary', onClick: () => finish(null) },
        { label: 'Save', className: 'btn-primary', onClick: () => finish(input.value.trim()) },
      ],
    });
  });
}

export function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

export function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

// Progressively enhance closedby="any" for Safari/older browsers (Modern Web Guidance)
export function installDialogLightDismissFallback() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    }
  }
}
