import type { IpcRenderer } from 'electron';

interface RecentPlayback {
  title: string;
  detail: string;
  previous?: string;
  next?: string;
}

function isLocalPlayer(frame: HTMLIFrameElement) {
  const url = new URL(frame.src, location.href);
  return (url.protocol === 'tau-player:' && url.hostname === 'bundle')
    || (url.protocol === 'http:' && url.hostname === 'tau-player.localhost');
}

function adjacentEpisode(direction: -1 | 1) {
  const route = /^\/titles\/(\d+)\/season\/(\d+)\/episode\/(\d+)\/?$/;
  const current = route.exec(location.pathname);
  if (!current) return undefined;
  const currentPath = location.pathname.replace(/\/$/, '');
  const paths = new Set([currentPath]);
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (link.origin === location.origin && route.exec(link.pathname)?.[1] === current[1]) {
      paths.add(link.pathname.replace(/\/$/, ''));
    }
  }
  const ordered = [...paths].sort((a, b) => {
    const left = route.exec(a);
    const right = route.exec(b);
    return Number(left?.[2]) - Number(right?.[2]) || Number(left?.[3]) - Number(right?.[3]);
  });
  return ordered[ordered.indexOf(currentPath) + direction];
}

function isVisible(frame: HTMLIFrameElement) {
  const box = frame.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && getComputedStyle(frame).visibility === 'visible';
}

export function installPlaybackDock(
  ipc: IpcRenderer,
  online: boolean,
  getMetadata: () => { title: string; seasonNumber?: string; episodeNumber?: string } | undefined,
  theme: string,
) {
  const host = document.createElement('aside');
  host.hidden = true;
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = theme.replace(':root', ':host') + `
    :host { position: fixed; inset: auto 0 0; z-index: 10000; color: var(--ui-text); font: 14px system-ui, sans-serif; }
    :host([hidden]) { display: none; }
    .bar { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 8px; padding: 8px 14px; min-height: 42px;
      background: var(--ui-surface); border-top: 1px solid var(--ui-border); }
    button { border: 0; border-radius: 8px; padding: 8px 12px; font: inherit; cursor: pointer;
      background: transparent; color: inherit; }
    button:hover { background: var(--ui-border); }
    button:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: -3px; }
    .bar { cursor: pointer; }
    button.details { min-width: 0; padding: 2px 4px; text-align: left; }
    button.details:hover { background: transparent; }
    .controls { display: flex; align-items: center; gap: 4px; }
    strong, small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    small { color: var(--ui-muted); margin-top: 2px; }
    button.play { color: var(--ui-action-text); background: var(--ui-action); }
    button:disabled { opacity: .65; }
  `;
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Mini oynatıcı');
  const details = document.createElement('button');
  details.type = 'button';
  details.setAttribute('aria-label', 'Bölümü duraklatılmış olarak aç');
  details.className = 'details';
  const title = document.createElement('strong');
  const detail = document.createElement('small');
  details.append(title, detail);
  const controlGroup = document.createElement('div');
  controlGroup.className = 'controls';
  bar.append(details, controlGroup);
  shadow.append(style, bar);
  document.body.append(host);

  const frames = () => Array.from(document.querySelectorAll('iframe')).filter(isLocalPlayer);
  let lastKey = '';
  let busy = false;
  let recent: RecentPlayback | null = null;

  const refresh = async () => {
    recent = await ipc.invoke('playback:getRecent') as RecentPlayback | null;
    host.hidden = !recent || (online && frames().some(isVisible));
    for (const [action, button] of controls) {
      button.disabled = busy || ((action === 'previous' || action === 'next') && !recent?.[action]);
    }
    const dockVisible = !host.hidden;
    document.documentElement.classList.toggle('animecix-recent-dock', dockVisible);
    if (recent) {
      title.textContent = recent.title;
      if (detail.dataset.error !== 'true') detail.textContent = recent.detail;
    }
  };

  const controls = ([
    ['previous', '⏮', 'Önceki bölüm'],
    ['play', '▶', 'Oynat'],
    ['next', '⏭', 'Sonraki bölüm'],
  ] as const).map(([action, symbol, label]) => {
    const button = document.createElement('button');
    button.className = action;
    button.textContent = symbol;
    button.title = label;
    button.setAttribute('aria-label', label);
    controlGroup.append(button);
    button.addEventListener('click', event => {
      event.stopPropagation();
      void navigate(action);
    });
    return [action, button] as const;
  });

  const navigate = async (action: 'open' | 'play' | 'previous' | 'next') => {
    if (busy) return;
    busy = true;
    details.disabled = true;
    for (const [, control] of controls) control.disabled = true;
    detail.dataset.error = 'false';
    try { await ipc.invoke('playback:returnToRecent', action); }
    catch {
      detail.dataset.error = 'true';
      detail.textContent = 'İşlem tamamlanamadı. Tekrar deneyin.';
    } finally {
      busy = false;
      details.disabled = false;
      update();
    }
  };
  bar.addEventListener('click', event => {
    if (event.target instanceof Node && controlGroup.contains(event.target)) return;
    void navigate('open');
  });

  if (online) {
    const playerReturn: Promise<{ hold: boolean } | null> = ipc.invoke('playback:claimReturn').catch(() => null);
    const notified = new WeakSet<HTMLIFrameElement>();
    window.addEventListener('message', async event => {
      if (event.data?.action !== 'currentTarget' && event.data?.action !== 'canPlay') return;
      const frame = frames().find(item => item.contentWindow === event.source);
      if (!frame || notified.has(frame)) return;
      const mode = await playerReturn;
      if (!mode || notified.has(frame) || (!mode.hold && event.data.action !== 'canPlay')) return;
      notified.add(frame);
      frame.focus({ preventScroll: true });
      const origin = new URL(frame.src, location.href).origin;
      frame.contentWindow?.postMessage(
        { action: 'animecix:focusPlayback', hold: mode.hold },
        origin === 'null' ? '*' : origin,
      );
    });
  }

  if (online) window.addEventListener('message', event => {
    const data = event.data;
    if (data?.action !== 'play' && !(data?.action === 'currentTime' && data.isPlaying)) return;
    if (!frames().some(frame => frame.contentWindow === event.source && isVisible(frame))) return;
    const metadata = getMetadata();
    const name = metadata?.title || document.title;
    const subtitle = [metadata?.seasonNumber && 'Sezon ' + metadata.seasonNumber,
      metadata?.episodeNumber && 'Bölüm ' + metadata.episodeNumber].filter(Boolean).join(' · ');
    const previous = adjacentEpisode(-1);
    const next = adjacentEpisode(1);
    const key = JSON.stringify([location.href, name, subtitle, previous, next]);
    if (key === lastKey) return;
    lastKey = key;
    void ipc.invoke('playback:rememberOnline', name, subtitle, previous, next).then(refresh).catch(() => { lastKey = ''; });
  });

  const update = () => void refresh().catch(() => { host.hidden = true; });
  update();
  window.setInterval(update, 1000);
}
