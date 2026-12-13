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

for (const action of ['check', 'verify', 'saves', 'github']) {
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


// Launcher-only music. No audio files are required by the online release.
function setupMusic() {
  const intro = new Audio('audio/waking-up.mp3');
  const theme = new Audio('audio/welcome-to-the-world.mp3');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'launcher-music';
  document.querySelector('nav').append(button);
  theme.loop = true;
  let enabled = localStorage.getItem('launcherMusic') !== 'off';
  let stopped = false;
  let transitioning = false;
  let fading = 1;
  let needsClick = false;
  const volume = .10;
  function render() {
    const level = enabled ? volume * fading : 0;
    const mix = transitioning && !theme.paused && Number.isFinite(intro.duration)
      ? Math.max(0, Math.min(1, 1 - (intro.duration - intro.currentTime) / 2)) : 0;
    intro.volume = level * (1 - mix);
    theme.volume = level * (intro.ended || intro.error ? 1 : mix);
    button.textContent = needsClick ? 'Play music' : enabled ? 'Music on' : 'Music off';
    button.setAttribute('aria-pressed', String(enabled && !needsClick));
  }
  function play(audio) {
    if (stopped) return;
    audio.play().then(() => { needsClick = false; render(); }).catch(error => {
      if (error.name === 'NotAllowedError') needsClick = true;
      else if (audio === intro) beginTheme();
      else button.hidden = true;
      render();
    });
  }
  function beginTheme() {
    if (transitioning || stopped) return;
    transitioning = true;
    play(theme);
  }
  function blend() {
    if (stopped || intro.ended || intro.error) return;
    render();
    requestAnimationFrame(blend);
  }
  intro.ontimeupdate = () => {
    if (!transitioning && intro.duration - intro.currentTime <= 2) {
      beginTheme();
      blend();
    }
  };
  intro.onended = () => { beginTheme(); render(); };
  button.onclick = () => {
    enabled = needsClick || !enabled;
    localStorage.setItem('launcherMusic', enabled ? 'on' : 'off');
    if (enabled && intro.paused && theme.paused) play(transitioning ? theme : intro);
    render();
  };
  byId('play').addEventListener('click', () => {
    if (stopped) return;
    stopped = true;
    byId('play').disabled = true;
    const delay = enabled && (!intro.paused || !theme.paused) ? 2000 : 0;
    setTimeout(() => view.postMessage('play'), delay);
    const start = performance.now();
    function fade(now) {
      fading = Math.max(0, 1 - (now - start) / 2000);
      render();
      if (fading > 0) requestAnimationFrame(fade);
      else { intro.pause(); theme.pause(); }
    }
    requestAnimationFrame(fade);
  });
  render();
  if (enabled) play(intro);
}
setupMusic();
