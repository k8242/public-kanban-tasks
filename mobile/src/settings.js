/**
 * "Where to keep your tasks" dialog: this phone only, or a Kanban server.
 * Opens on first launch and from the sync status in the header.
 */
(function () {
  const platform = window.KanbanPlatform;
  const store = window.kanbanStore;
  const DEFAULT_PORT = '8080'; // The port serve.py uses
  const CHECK_TIMEOUT_MS = 8000;

  const dialog = document.createElement('div');
  dialog.id = 'storage-modal';
  dialog.className = 'modal-overlay';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'storage-heading');
  dialog.innerHTML = `
    <div class="modal-dialog app-dialog">
      <div class="modal-header">
        <h2 id="storage-heading">Where to keep your tasks</h2>
      </div>
      <form id="storage-form" novalidate>
        <div class="modal-body">
          <label class="storage-option">
            <input type="radio" name="storage-mode" value="phone">
            <span><strong>This phone only</strong><small>Works without a server. Tasks stay on this phone.</small></span>
          </label>
          <label class="storage-option">
            <input type="radio" name="storage-mode" value="server">
            <span><strong>Connect to a server</strong><small>Syncs with your other devices. Tasks already on this phone are added to the server.</small></span>
          </label>
          <div id="storage-server-fields">
            <label for="storage-server-url">Server address</label>
            <input type="text" id="storage-server-url" class="form-input" inputmode="url" autocapitalize="none"
              autocomplete="off" autocorrect="off" spellcheck="false" placeholder="192.168.1.20:8080">
          </div>
          <button type="button" class="btn btn-secondary" id="storage-sync-now">Sync now</button>
          <p id="storage-message" class="app-dialog-message" role="status"></p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="storage-cancel">Close</button>
          <button type="submit" class="btn btn-primary" id="storage-save">Continue</button>
        </div>
      </form>
    </div>`;
  document.getElementById('app').appendChild(dialog);

  const find = id => dialog.querySelector(`#${id}`);
  const urlInput = find('storage-server-url');
  const message = find('storage-message');
  const saveButton = find('storage-save');
  const selectedMode = () => (dialog.querySelector('input[name="storage-mode"]:checked') || {}).value;

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle('is-error', isError);
  }

  function updateForm() {
    const mode = selectedMode();
    find('storage-server-fields').hidden = mode !== 'server';
    saveButton.disabled = !mode;
    saveButton.textContent = mode === 'server' ? 'Connect' : 'Continue';
  }

  /** Accept what people type, such as "192.168.1.20", and return a full address. */
  function parseServerUrl(text) {
    const typed = text.trim();
    const hasScheme = /^https?:\/\//i.test(typed);
    if (!typed || (!hasScheme && typed.includes('://'))) return null;
    try {
      const url = new URL(hasScheme ? typed : `http://${typed}`);
      if (!hasScheme && !url.port && !/:80(\/|$)/.test(typed)) url.port = DEFAULT_PORT;
      return url.origin + url.pathname.replace(/\/+$/, '');
    } catch (e) {
      return null;
    }
  }

  async function checkServer(url) {
    const res = await platform.request(`${url}/api/health`, {}, CHECK_TIMEOUT_MS);
    const health = res.ok ? await res.json() : null;
    if (!health || health.mode !== 'server-hosted') throw new Error('Not a Kanban server');
    return health;
  }

  async function connect() {
    const url = parseServerUrl(urlInput.value);
    if (!url) {
      showMessage('Enter the address you use to open Kanban in a browser, such as 192.168.1.20:8080.', true);
      return;
    }
    showMessage(`Connecting to ${url}...`);
    let health;
    try {
      health = await checkServer(url);
    } catch (e) {
      console.warn('Server check failed', e);
      showMessage(`No Kanban server answered at ${url}. Check the address, that the server is running, and that your VPN is on.`, true);
      return;
    }
    platform.useServer(url);
    // Servers from before serverId was added are recognized by their address
    const synced = await store.changeServer(health.serverId || url);
    find('storage-sync-now').hidden = false;
    if (synced) close();
    else showMessage('Connected, but the first sync did not finish. Tap "Sync now" to try again.', true);
  }

  function open() {
    const input = dialog.querySelector(`input[value="${platform.mode}"]`);
    dialog.querySelectorAll('input[type="radio"]').forEach(radio => { radio.checked = radio === input; });
    urlInput.value = platform.lastServerUrl.replace(/^http:\/\//, '');
    find('storage-cancel').hidden = !platform.mode;
    find('storage-sync-now').hidden = !platform.serverUrl;
    showMessage(platform.mode ? store.syncMessage || '' : '');
    updateForm();
    dialog.classList.add('open');
  }

  function close() {
    dialog.classList.remove('open');
    updateServerLinks();
    platform.updateReminders();
    if (window.kanbanApp) window.kanbanApp.updateDatabaseSelector();
  }

  /** The log page is on the server, so its button only makes sense when connected. */
  function updateServerLinks() {
    const logs = document.querySelector('.btn-python-logs');
    if (!logs) return;
    logs.style.display = platform.serverUrl ? '' : 'none';
    logs.href = `${platform.serverUrl}/api/logs`;
  }

  dialog.addEventListener('change', event => {
    // Only for the choice: clearing the message when the address loses focus would move
    // the button away from the finger that is tapping it
    if (event.target.type !== 'radio') return;
    showMessage('');
    updateForm();
  });
  find('storage-sync-now').addEventListener('click', async event => {
    event.target.disabled = true;
    showMessage('Syncing...');
    const synced = await store.fetchFromServer();
    event.target.disabled = false;
    showMessage(store.syncMessage, !synced);
  });
  find('storage-cancel').addEventListener('click', close);
  find('storage-form').addEventListener('submit', async event => {
    event.preventDefault();
    saveButton.disabled = true;
    try {
      if (selectedMode() === 'server') await connect();
      else {
        platform.usePhone();
        await store.changeServer();
        close();
      }
    } finally {
      saveButton.disabled = false;
    }
  });

  platform.openSettings = open;
  updateServerLinks();
  if (!platform.mode) open();
})();
