import type { AnimecixAPI } from '../types/animecix-api';

type NavigationApi = Pick<AnimecixAPI, 'showDownloads' | 'showLibrary' | 'hideLibrary'>;

export function mountAppNavigation(api: NavigationApi, hosted: boolean) {
  const page = hosted ? 'site' : location.pathname === '/downloads' ? 'downloads' : 'library';
  const header = document.createElement('header');
  header.id = 'animecix-app-navigation';
  if (navigator.platform.startsWith('Mac')) header.className = 'mac';

  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Uygulama gezinmesi');
  const error = document.createElement('span');
  error.setAttribute('role', 'alert');

  const controls = [
    { label: '←', name: 'Geri', action: () => history.back() },
    { label: '→', name: 'İleri', action: () => history.forward() },
    { label: 'Yenile', action: () => location.reload() },
    { label: 'Ana sayfa', page: 'site', action: () => hosted ? location.assign('/') : api.hideLibrary() },
    { label: 'İndirilenler', page: 'downloads', action: () => api.showDownloads() },
    { label: 'Kütüphane', page: 'library', action: () => api.showLibrary() },
  ];

  for (const control of controls) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = control.label;
    if (control.name) {
      button.title = control.name;
      button.setAttribute('aria-label', control.name);
    }
    const updateActive = () => {
      if (!control.page) return;
      const current = control.page === page && (!hosted || location.pathname === '/');
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    };
    updateActive();
    if (hosted && control.page === 'site') {
      window.addEventListener('popstate', updateActive);
      const navigation = (window as Window & { navigation?: EventTarget }).navigation;
      navigation?.addEventListener('currententrychange', updateActive);
    }
    button.addEventListener('click', async () => {
      try {
        error.textContent = '';
        await control.action();
      } catch {
        error.textContent = 'Sayfa açılamadı. Tekrar deneyin.';
      }
    });
    nav.append(button);
  }

  header.append(nav, error);
  document.body.prepend(header);
  if (hosted) document.documentElement.classList.add('animecix-hosted-navigation');
}
