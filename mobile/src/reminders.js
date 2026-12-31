/**
 * Morning summary: a daily notification with the tasks that are due and overdue, and the
 * dialog to change its time or turn it off. Every change to the tasks updates the
 * notifications planned for the coming days.
 */
(function () {
  const platform = window.KanbanPlatform;
  const store = window.kanbanStore;
  const Notifications = window.Capacitor.registerPlugin('LocalNotifications');
  const App = window.Capacitor.registerPlugin('App');

  const TIME_KEY = 'kanban_summary_time';
  const OFF_KEY = 'kanban_summary_off';
  const ASKED_KEY = 'kanban_summary_asked'; // Set once Android's permission question was shown
  const DEFAULT_TIME = '09:00';
  const CHANNEL = 'morning-summary';
  const UPDATE_DELAY_MS = 1000;

  let planned = null; // What Android has been given, to skip updates that change nothing
  let updateTimeout = null;
  let running = Promise.resolve();

  const isOn = () => localStorage.getItem(OFF_KEY) !== '1';
  const time = () => localStorage.getItem(TIME_KEY) || DEFAULT_TIME;

  /** Open and finished tasks of every database that has a copy on this phone. */
  function allTasks() {
    const databases = [...new Set([store.currentDb, ...store.databases])];
    return databases.flatMap(db => store.readBoard(db).tasks);
  }

  /** Android asks only once by itself. After that, turning the summary on asks again. */
  async function mayNotify(ask) {
    const { display } = await Notifications.checkPermissions();
    if (display === 'granted') return true;
    if (!ask && localStorage.getItem(ASKED_KEY)) return false;
    localStorage.setItem(ASKED_KEY, '1');
    return (await Notifications.requestPermissions()).display === 'granted';
  }

  async function updateNow(ask) {
    if (!platform.mode) return true; // Still choosing where to keep tasks
    const entries = isOn() ? KanbanSummary.plan(allTasks(), time()) : [];
    const allowed = !isOn() || await mayNotify(ask);
    const next = JSON.stringify(allowed ? entries : []);
    if (next === planned) return allowed;

    planned = null;
    const keep = new Set(allowed ? entries.map(e => e.id) : []);
    const { notifications: pending } = await Notifications.getPending();
    const outdated = pending.filter(n => !keep.has(n.id)).map(({ id }) => ({ id }));
    if (outdated.length > 0) await Notifications.cancel({ notifications: outdated });
    if (keep.size > 0) {
      await Notifications.createChannel({ id: CHANNEL, name: 'Morning summary', importance: 3 });
      // Asking for an exact alarm without the permission would open Android's settings
      const { exact_alarm: exact } = await Notifications.checkExactNotificationSetting();
      await Notifications.schedule({
        notifications: entries.map(({ at, ...text }) => ({
          ...text,
          channelId: CHANNEL,
          isExactNotification: exact === 'granted',
          schedule: { at, allowWhileIdle: true }
        }))
      });
    }
    planned = next;
    return allowed;
  }

  /** Update the planned notifications, one update at a time. Resolves to false if Android blocks them. */
  function update(ask = false) {
    clearTimeout(updateTimeout);
    running = running.then(() => updateNow(ask)).catch(e => {
      console.error('Could not plan the morning summary', e);
      return null;
    });
    return running;
  }

  store.subscribe(() => {
    clearTimeout(updateTimeout);
    updateTimeout = setTimeout(update, UPDATE_DELAY_MS);
  });
  // On return the date may have changed. On leaving, there may be no time for the delay.
  App.addListener('appStateChange', () => update());

  const dialog = document.createElement('div');
  dialog.id = 'summary-modal';
  dialog.className = 'modal-overlay';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'summary-heading');
  dialog.innerHTML = `
    <div class="modal-dialog app-dialog">
      <div class="modal-header">
        <h2 id="summary-heading">Morning summary</h2>
      </div>
      <form id="summary-form">
        <div class="modal-body">
          <label class="summary-row">
            <input type="checkbox" id="summary-on">
            <span>Notify me about tasks that are due or overdue</span>
          </label>
          <label class="summary-row">
            <span>Time</span>
            <input type="time" id="summary-time" class="form-input" required>
          </label>
          <p class="app-dialog-note">There is no notification on days with nothing due. The summary uses the tasks this phone had when you last used the app.</p>
          <p id="summary-message" class="app-dialog-message" role="status"></p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="summary-cancel">Close</button>
          <button type="submit" class="btn btn-primary">Save</button>
        </div>
      </form>
    </div>`;
  document.getElementById('app').appendChild(dialog);

  const find = id => dialog.querySelector(`#${id}`);
  const close = () => dialog.classList.remove('open');

  function showMessage(text, isError = false) {
    find('summary-message').textContent = text;
    find('summary-message').classList.toggle('is-error', isError);
  }

  async function open() {
    find('summary-on').checked = isOn();
    find('summary-time').value = time();
    showMessage('');
    dialog.classList.add('open');
    if (isOn()) showResult(await update());
  }

  function showResult(allowed) {
    if (allowed === null) showMessage('The summary could not be planned. Try saving again.', true);
    else if (!allowed) showMessage('Android is blocking notifications for Kanban. Allow them in the phone\'s settings under Apps, Kanban, Notifications.', true);
    else {
      const [next] = KanbanSummary.plan(allTasks(), time());
      const when = next && next.at.toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      showMessage(next ? `Next: ${when}, ${next.title}.` : 'Nothing is due in the next 30 days.');
    }
  }

  find('summary-cancel').addEventListener('click', close);
  find('summary-form').addEventListener('submit', async event => {
    event.preventDefault();
    localStorage.setItem(OFF_KEY, find('summary-on').checked ? '0' : '1');
    localStorage.setItem(TIME_KEY, find('summary-time').value);
    const allowed = await update(true);
    if (isOn()) showResult(allowed);
    else close();
  });

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-icon';
  button.id = 'btn-summary';
  button.title = 'Morning summary';
  button.setAttribute('aria-label', 'Morning summary');
  button.textContent = '🔔';
  button.addEventListener('click', open);
  document.getElementById('btn-export-json').before(button);

  platform.updateReminders = update;
  update();
})();
