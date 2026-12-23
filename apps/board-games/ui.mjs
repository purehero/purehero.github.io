export const $ = id => document.getElementById(id);
export const icon = name => `<svg aria-hidden="true" class="glyph"><use href="../board-games/icons.svg#${name}"/></svg>`;
export const escape = text => String(text).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

export function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
export function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}
export function language(key, choices) {
  let home;
  try { home = localStorage.getItem('purehero.language'); } catch { /* Private mode. */ }
  return [read(key, ''), home, ...navigator.languages.map(s => s.split('-')[0])]
    .find(lang => choices.includes(lang)) ?? 'en';
}
export function picker(choices, current, label) {
  const options = Object.entries(choices).map(([code, name]) =>
    `<option value="${code}" lang="${code}" ${current === code ? 'selected' : ''}>${name}</option>`);
  return `<label class="locale">${icon('globe')}<span>${choices[current]}</span>
    <select id="locale" aria-label="${label}">${options.join('')}</select></label>`;
}
export const brand = `<a class="brand" href="../../#projects" dir="ltr">${icon('back')}
  <img src="../../site/home/mark.svg" alt="" width="30" height="28">purehero</a>`;
export function soundButton(on, label) {
  return `<button class="round" data-action="sound" aria-pressed="${on}" aria-label="${label}"
    title="${label}">${icon(on ? 'speaker' : 'mute')}</button>`;
}

export function modal(title, body, closeLabel) {
  const dialog = $('dialog');
  dialog.innerHTML = `<header><h2 id="dialog-heading">${title}</h2>
    <button class="round" aria-label="${closeLabel}" data-action="dismiss">${icon('close')}</button></header>${body}`;
  if (!dialog.open) dialog.showModal();
}
export function bind(onAction, selectLocale, back) {
  const dialog = $('dialog');
  document.addEventListener('click', e => {
    const button = e.target.closest('button[data-action]');
    if (button && !button.disabled) {
      if (button.dataset.action === 'dismiss') dialog.close();
      else onAction(button.dataset.action, button.dataset.value, button);
    }
    if (e.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientY < rect.top || e.clientX > rect.right || e.clientY > rect.bottom) dialog.close();
    }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'locale') selectLocale(e.target.value);
  });
  document.addEventListener('keydown', e => {
    if (dialog.open || e.defaultPrevented || e.repeat || e.target.matches('select,input,textarea')) return;
    if (e.key === 'Escape') { e.preventDefault(); back(); }
  });
}
