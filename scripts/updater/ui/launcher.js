'use strict';

const view = window.chrome.webview;
const byId = id => document.getElementById(id);
const tabs = document.querySelectorAll('[data-page]');
let requestedNotes = false;

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    for (const item of tabs) {
      const active = item === tab;
      byId(item.dataset.page).hidden = !active;
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }
    if (tab.dataset.page === 'notes' && !requestedNotes) {
      requestedNotes = true;
      view.postMessage('notes');
    }
  });
}

for (const action of ['play', 'check', 'verify', 'saves', 'github']) {
  byId(action).addEventListener('click', () => view.postMessage(action));
}

view.addEventListener('message', ({ data }) => {
  if (data.type === 'state') {
    byId('status').textContent = data.status;
    byId('version').textContent = data.version ? 'Installed v' + data.version : 'Not installed';
    const progress = byId('progress');
    progress.hidden = !data.busy;
    if (data.percent < 0) progress.removeAttribute('value');
    else progress.value = data.percent;
    progress.max = 100;
    byId('play').disabled = !data.canPlay;
    byId('check').disabled = data.busy || data.pendingRecovery;
    byId('verify').disabled = data.busy;
    byId('saves').disabled = data.busy;
  } else if (data.type === 'notes') {
    byId('notes-status').textContent = data.status;
    byId('releases').replaceChildren(...data.releases.map(release => {
      const article = document.createElement('article');
      const title = document.createElement('h2');
      title.textContent = release.title;
      const body = document.createElement('p');
      body.textContent = release.body;
      article.append(title, body);
      return article;
    }));
  }
});

view.postMessage('ready');
