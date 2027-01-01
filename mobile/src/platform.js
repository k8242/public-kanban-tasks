/**
 * Connects the shared web code to Android. The store in models.js and the views look
 * for `window.KanbanPlatform`, which exists only in the app.
 */
(function () {
  const { registerPlugin } = window.Capacitor;
  const Http = registerPlugin('CapacitorHttp');
  const Filesystem = registerPlugin('Filesystem');
  const Share = registerPlugin('Share');
  const App = registerPlugin('App');

  const MODE_KEY = 'kanban_app_mode'; // 'phone' | 'server', unset until the first choice
  const URL_KEY = 'kanban_server_url';

  let inFront = true;
  let focused = true; // False under the notification shade or a system dialog

  const platform = {
    mode: localStorage.getItem(MODE_KEY),
    lastServerUrl: localStorage.getItem(URL_KEY) || '',

    /** Address of the server in use, or an empty string when data stays on the phone. */
    get serverUrl() {
      return this.mode === 'server' ? this.lastServerUrl : '';
    },

    usePhone() {
      this.mode = 'phone';
      localStorage.setItem(MODE_KEY, 'phone');
    },

    useServer(url) {
      this.mode = 'server';
      this.lastServerUrl = url;
      localStorage.setItem(URL_KEY, url);
      localStorage.setItem(MODE_KEY, 'server');
    },

    /** False while the app is in the background or has lost the focus. */
    isActive: () => inFront && focused,

    /** Call `callback` when it is worth syncing again although nothing was edited. */
    onWake(callback) {
      App.addListener('appStateChange', ({ isActive }) => {
        inFront = isActive;
        focused = isActive;
        if (isActive) callback();
      });
      window.addEventListener('online', callback);
      window.addEventListener('blur', () => { focused = false; });
      // Turning on a VPN from the quick settings causes no other event than this one.
      // A touch also counts, in case Android doesn't report that the focus is back.
      ['focus', 'pointerdown'].forEach(type => window.addEventListener(type, () => {
        if (focused) return;
        focused = true;
        const store = window.kanbanStore;
        if (store.serverAvailable === false || store.hasUnsentEdits()) callback();
      }, true));
    },

    /** Send a request outside the web page and return the parts of a `Response` the store uses. */
    async request(url, options = {}, timeoutMs = 15000) {
      const res = await Http.request({
        url,
        method: options.method || 'GET',
        headers: options.headers || {},
        data: options.body,
        connectTimeout: Math.min(timeoutMs, 10000),
        readTimeout: timeoutMs
      });
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        json: async () => (typeof res.data === 'string' ? JSON.parse(res.data) : res.data)
      };
    },

    async shareFile(name, text) {
      try {
        const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
        await Share.share({ title: name, files: [uri] });
      } catch (e) {
        if (/cancel/i.test(e.message || '')) return;
        console.error('Could not share file', e);
        alert('The file could not be shared.');
      }
    },

    openSettings() {}, // Set by settings.js
    updateReminders() {}, // Set by reminders.js
    closeMenu: () => false // Set by header.js
  };
  window.KanbanPlatform = platform;

  // The back button closes an open dialog or panel first, then leaves the app
  App.addListener('backButton', () => {
    if (platform.closeMenu()) return;
    const open = document.querySelector('.modal-overlay.open, .tag-menu-popup');
    if (open) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      return;
    }
    App.minimizeApp();
  });
})();
