/**
 * Offline and multi-device sync tests. Run with `node test_sync.js`.
 *
 * Starts serve.py from a temporary folder, so real data is never touched, and runs
 * the real store in several simulated devices whose network can be switched off.
 */
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const vm = require('vm');

const SOURCES = ['js/sync-merge.js', 'js/models.js'].map(f => fs.readFileSync(path.join(__dirname, f), 'utf8'));
let baseUrl = '';

class Device {
  constructor(db = 'default', storage = {}, platform = null) {
    this.platform = platform;
    this.online = true;
    this.loseNextSaveReply = false;
    this.retryWaits = [];
    this.fastRetries = Boolean(platform);
    this.requests = [];
    this.focused = true;
    this.listeners = {};
    this.storage = storage;
    if (db !== 'default') this.storage.kanban_active_db = db;
  }

  /** Open the app. Calling it again acts like a reload with the same local storage. */
  async open() {
    const { storage } = this;
    const self = this;
    if (this.store) clearTimeout(this.store.saveTimeout);
    this.listeners = {};
    const addEventListener = (type, run) => { (this.listeners[type] = this.listeners[type] || []).push(run); };
    const context = {
      console: { log() {}, warn() {}, error() {} },
      localStorage: {
        getItem: k => (k in storage ? storage[k] : null),
        setItem: (k, v) => { storage[k] = String(v); },
        removeItem: k => { delete storage[k]; }
      },
      location: { protocol: 'http:' },
      addEventListener,
      document: { visibilityState: 'visible', hasFocus: () => self.focused, addEventListener },
      setInterval() { assert.fail('must not use a repeating timer'); },
      setTimeout, clearTimeout, AbortController,
      async fetch(url, options = {}) {
        self.requests.push(url);
        if (!self.online) throw new Error('offline');
        const res = await fetch(baseUrl + url, options);
        if (options.method === 'PUT' && self.loseNextSaveReply) {
          self.loseNextSaveReply = false;
          throw new Error('connection reset');
        }
        return res;
      }
    };
    context.window = context;
    if (this.platform) context.KanbanPlatform = this.platform;
    vm.createContext(context);
    SOURCES.forEach(source => vm.runInContext(source, context));
    this.store = context.kanbanStore;
    // Long retry waits run 1000 times faster and are recorded
    const { setRetryTimer } = this.store;
    this.store.setRetryTimer = delay => {
      const speedUp = this.fastRetries && delay >= 15000;
      if (speedUp) this.retryWaits.push(delay / 1000);
      setRetryTimer.call(this.store, speedUp ? delay / 1000 : delay);
    };
    await this.sync();
    return this;
  }

  async sync() {
    return this.store.syncAll();
  }

  /** Send an event such as `focus` or `click` to the page. */
  fire(type) {
    (this.listeners[type] || []).forEach(run => run({ type }));
  }

  titles() {
    return plain(this.store.tasks.map(t => t.title)).sort();
  }

  task(id) {
    return this.store.getTask(id);
  }
}

/** The Android app: starts on the phone only, and reaches servers through the platform object. */
function phone(storage = {}) {
  const platform = {
    serverUrl: '',
    requests: 0,
    active: true,
    wake: () => {},
    isActive: () => platform.active,
    onWake: callback => { platform.wake = callback; },
    request: (url, options) => {
      platform.requests += 1;
      if (!device.online) throw new Error('offline');
      return fetch(url, options);
    }
  };
  const device = new Device('default', storage, platform);
  device.connect = (url = baseUrl, id = 'server-1') => {
    platform.serverUrl = url;
    return device.store.changeServer(id);
  };
  device.disconnect = () => {
    platform.serverUrl = '';
    return device.store.changeServer();
  };
  return device;
}

async function serverBoard(db = 'default') {
  return (await fetch(`${baseUrl}/api/board?db=${db}`)).json();
}

async function put(db, body) {
  return fetch(`${baseUrl}/api/board?db=${db}`, { method: 'PUT', body: JSON.stringify(body) });
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const plain = value => JSON.parse(JSON.stringify(value));

/** Two devices that both have tasks a, b and c. */
async function twoDevices(db) {
  const one = await new Device(db).open();
  ['a', 'b', 'c'].forEach(id => one.store.addTask({ id, title: id }));
  await one.sync();
  const two = await new Device(db).open();
  assert.deepStrictEqual(two.titles(), ['a', 'b', 'c']);
  return [one, two];
}

async function assertSame(db, ...devices) {
  const server = await serverBoard(db);
  devices.forEach(d => {
    assert.deepStrictEqual(plain(d.store.tasks), server.tasks);
    assert.deepStrictEqual(plain(d.store.trash), server.trash);
  });
}

const tests = {
  async 'offline edits reach the server after reconnecting'(db) {
    const [one] = await twoDevices(db);
    one.online = false;
    one.store.addTask({ id: 'd', title: 'd' });
    await one.sync();
    one.store.addTask({ id: 'e', title: 'e' });
    one.online = true;
    await one.sync();
    assert.deepStrictEqual((await serverBoard(db)).tasks.map(t => t.id), ['a', 'b', 'c', 'd', 'e']);
    assert.strictEqual(one.store.syncStatus, 'synced');
  },

  async 'offline edits survive reloads, both offline and back online'(db) {
    const [one] = await twoDevices(db);
    one.online = false;
    one.store.addTask({ id: 'd', title: 'd' });
    await one.sync();
    await one.open();
    assert.deepStrictEqual(one.titles(), ['a', 'b', 'c', 'd']);
    one.online = true;
    await one.open();
    assert.deepStrictEqual(one.titles(), ['a', 'b', 'c', 'd']);
    await assertSame(db, one);
  },

  async 'edits to different tasks and fields on two devices are combined'(db) {
    const [one, two] = await twoDevices(db);
    one.online = false;
    one.store.updateTask('a', { title: 'a renamed' });
    one.store.updateTask('b', { tags: ['home'] });
    one.store.addTask({ id: 'd', title: 'd' });
    two.store.moveTask('a', 'in_progress');
    two.store.updateTask('b', { tags: ['work'] });
    two.store.addTask({ id: 'e', title: 'e' });
    await two.sync();
    one.online = true;
    await one.sync();
    await two.sync();
    assert.strictEqual(two.task('a').title, 'a renamed');
    assert.strictEqual(two.task('a').columnId, 'in_progress');
    assert.deepStrictEqual(plain(two.task('b').tags).sort(), ['home', 'work']);
    assert.deepStrictEqual(two.titles(), ['a renamed', 'b', 'c', 'd', 'e']);
    await assertSame(db, one, two);
  },

  async 'the newer edit wins when both change the same field'(db) {
    const [one, two] = await twoDevices(db);
    one.online = false;
    one.store.updateTask('a', { title: 'older' });
    await pause(5);
    two.store.updateTask('a', { title: 'newer' });
    await two.sync();
    one.online = true;
    await one.sync();
    assert.strictEqual(one.task('a').title, 'newer');
    await assertSame(db, one);
  },

  async 'simultaneous online saves do not overwrite each other'(db) {
    const [one, two] = await twoDevices(db);
    one.store.addTask({ id: 'd', title: 'd' });
    two.store.addTask({ id: 'e', title: 'e' });
    await Promise.all([one.sync(), two.sync()]);
    await Promise.all([one.sync(), two.sync()]);
    assert.deepStrictEqual(one.titles(), ['a', 'b', 'c', 'd', 'e']);
    await assertSame(db, one, two);
  },

  async 'deletions stay deleted, and an edited task stays recoverable'(db) {
    const [one, two] = await twoDevices(db);
    one.online = false;
    one.store.deleteTask('a');
    one.store.deleteTask('b');
    one.store.permanentlyDeleteTask('b');
    two.store.updateTask('a', { title: 'a edited' });
    two.store.addTask({ id: 'd', title: 'd' });
    await two.sync();
    one.online = true;
    await one.sync();
    await two.sync();
    assert.deepStrictEqual(two.titles(), ['c', 'd']);
    assert.deepStrictEqual(two.store.trash.map(t => t.title).join(), 'a edited');
    await assertSame(db, one, two);
  },

  async 'a permanent delete does not discard an edit made elsewhere'(db) {
    const [one, two] = await twoDevices(db);
    one.online = false;
    one.store.deleteTask('a');
    one.store.permanentlyDeleteTask('a');
    two.store.updateTask('a', { title: 'a edited' });
    await two.sync();
    one.online = true;
    await one.sync();
    assert.ok(one.titles().includes('a edited'));
  },

  async 'emptying the trash reaches other devices'(db) {
    const [one, two] = await twoDevices(db);
    one.store.deleteTask('a');
    await one.sync();
    one.store.emptyTrash();
    await one.sync();
    await two.sync();
    assert.strictEqual((await serverBoard(db)).trash.length, 0);
    assert.strictEqual(two.store.trash.length, 0);
    assert.deepStrictEqual(two.titles(), ['b', 'c']);
  },

  async 'a recurring task completed on both devices advances once'(db) {
    const [one, two] = await twoDevices(db);
    one.store.updateTask('a', { repeat: { type: 'weekly' }, dueDate: '2026-01-05' });
    await one.sync();
    await two.sync();
    one.online = false;
    one.store.moveTask('a', 'done');
    two.store.moveTask('a', 'done');
    const due = two.task('a').dueDate;
    await two.sync();
    one.online = true;
    await one.sync();
    assert.strictEqual(one.task('a').dueDate, due);
    assert.strictEqual(one.task('a').completionHistory.length, 1);
  },

  async 'reordering is kept while the other device adds a task'(db) {
    const [one, two] = await twoDevices(db);
    one.online = false;
    one.store.moveTask('c', 'backlog', 0);
    two.store.addTask({ id: 'd', title: 'd' });
    await two.sync();
    one.online = true;
    await one.sync();
    assert.deepStrictEqual(one.store.tasks.map(t => t.id).filter(id => id !== 'd').join(), 'c,a,b');
    assert.ok(one.task('d'));
  },

  async 'a save whose reply was lost is not duplicated or undone'(db) {
    const [one, two] = await twoDevices(db);
    one.loseNextSaveReply = true;
    one.store.addTask({ id: 'd', title: 'd' });
    assert.strictEqual(await one.sync(), false);
    await two.sync();
    two.store.updateTask('d', { title: 'd edited' });
    await two.sync();
    await one.sync();
    assert.deepStrictEqual(one.titles(), ['a', 'b', 'c', 'd edited']);
    await assertSame(db, one, two);
  },

  async 'an edit made while a save is in flight is also sent'(db) {
    const [one] = await twoDevices(db);
    one.store.updateTask('a', { title: 'first' });
    const running = one.sync();
    one.store.updateTask('a', { title: 'second' });
    await running;
    await one.sync();
    assert.strictEqual((await serverBoard(db)).tasks.find(t => t.id === 'a').title, 'second');
  },

  async 'offline edits stranded by the previous version are recovered'(db) {
    await twoDevices(db);
    const board = await serverBoard(db);
    const { revision, ...old } = board;
    old.tasks.push({ id: 'stranded', title: 'stranded', columnId: 'backlog' });
    old.updatedAt = new Date(Date.now() + 5000).toISOString();
    const upgraded = await new Device(db, { [`kanban_board_${db}`]: JSON.stringify(old) }).open();
    assert.ok(upgraded.titles().includes('stranded'));
    await assertSame(db, upgraded);
  },

  async 'an outdated copy from the previous version does not override the server'(db) {
    const [one] = await twoDevices(db);
    const { revision, ...old } = await serverBoard(db);
    old.updatedAt = '2020-01-01T00:00:00Z';
    one.store.deleteTask('a');
    one.store.emptyTrash();
    await one.sync();
    const upgraded = await new Device(db, { [`kanban_board_${db}`]: JSON.stringify(old) }).open();
    assert.deepStrictEqual(upgraded.titles(), ['b', 'c']);
  },

  async 'edits to a database that is no longer open are still sent'(db) {
    const [one] = await twoDevices(db);
    one.online = false;
    one.store.addTask({ id: 'd', title: 'd' });
    await one.sync();
    await one.store.switchDatabase('default');
    one.online = true;
    await one.sync();
    assert.ok((await serverBoard(db)).tasks.some(t => t.id === 'd'));
  },

  async 'a database created offline is kept and uploaded'(db) {
    const one = await new Device().open();
    one.online = false;
    await one.sync();
    await one.store.createDatabase(db);
    one.store.addTask({ id: 'n', title: 'n' });
    await one.store.switchDatabase('default');
    one.online = true;
    await one.open();
    assert.ok(one.store.databases.includes(db));
    assert.deepStrictEqual((await serverBoard(db)).tasks.map(t => t.id), ['n']);
  },

  async 'moving a task to another database keeps that database\'s changes'(db) {
    const [one, two] = await twoDevices(db);
    const target = `${db}_target`;
    const other = await new Device(target).open();
    other.store.addTask({ id: 'x', title: 'x' });
    await other.sync();
    one.online = false;
    await one.sync();
    await one.store.copyOrMoveTasksToDatabase(['a'], target, 'move');
    one.online = true;
    await one.sync();
    await two.sync();
    assert.deepStrictEqual(two.titles(), ['b', 'c']);
    assert.deepStrictEqual((await serverBoard(target)).tasks.map(t => t.id).sort(), ['a', 'x']);
  },

  async 'importing a backup replaces the board'(db) {
    const [one, two] = await twoDevices(db);
    assert.ok(one.store.importJson(JSON.stringify({ tasks: [{ id: 'z', title: 'z' }] }), db));
    await one.store.lastImportPromise;
    await two.sync();
    assert.deepStrictEqual(two.titles(), ['z']);
  },

  async 'the app works without a server and keeps tasks across restarts'() {
    const app = phone();
    app.platform.request = () => assert.fail('must not contact a server');
    await app.open();
    app.store.addTask({ id: 'p', title: 'p' });
    await app.store.createDatabase('home');
    app.store.addTask({ id: 'h', title: 'h' });
    await app.open();
    assert.deepStrictEqual(app.titles(), ['h']);
    await app.store.switchDatabase('default');
    assert.deepStrictEqual(app.titles(), ['p']);
    assert.strictEqual(app.store.syncStatus, 'local');
  },

  async 'connecting the app to a server adds its tasks and keeps the server\'s'(db) {
    const server = await new Device().open();
    server.store.addTask({ id: `${db}_s`, title: 'on server' });
    server.store.columns[0].title = 'Renamed on server';
    server.store.save();
    await server.sync();
    const app = await phone().open();
    app.store.addTask({ id: `${db}_p`, title: 'on phone' });
    await app.store.createDatabase(db);
    app.store.addTask({ id: 'h', title: 'h' });
    assert.strictEqual(await app.connect(), true);
    await server.sync();
    assert.ok(server.task(`${db}_s`) && server.task(`${db}_p`));
    assert.strictEqual(server.store.columns[0].title, 'Renamed on server');
    assert.deepStrictEqual((await serverBoard(db)).tasks.map(t => t.id), ['h']);
    assert.ok(app.store.databases.includes(db));
  },

  async 'going phone-only and back to the same server merges both sides'(db) {
    const server = await new Device().open();
    ['a', 'b'].forEach(id => server.store.addTask({ id: `${db}_${id}`, title: id }));
    await server.sync();
    const app = await phone().open();
    await app.connect();
    await app.disconnect();
    app.store.deleteTask(`${db}_a`);
    app.store.permanentlyDeleteTask(`${db}_a`);
    app.store.addTask({ id: `${db}_c`, title: 'c' });
    await app.open();
    server.store.updateTask(`${db}_b`, { title: 'b edited' });
    await server.sync();
    assert.ok(await app.connect(baseUrl.replace('127.0.0.1', 'localhost'))); // Same server, new address
    await server.sync();
    assert.strictEqual(server.task(`${db}_a`), undefined);
    assert.strictEqual(app.task(`${db}_b`).title, 'b edited');
    assert.ok(server.task(`${db}_c`));
  },

  async 'connecting to a different server does not delete its tasks'(db) {
    const app = await phone().open();
    await app.connect(baseUrl, 'server-1');
    app.store.addTask({ id: `${db}_x`, title: 'x' });
    await app.store.syncDatabase();
    const before = (await serverBoard()).tasks.length;
    app.store.tasks = [];
    app.store.save();
    await app.disconnect();
    await app.connect(baseUrl, 'server-2');
    assert.strictEqual((await serverBoard()).tasks.length, before);
  },

  async 'the app sends nothing while idle, and syncs after an edit and on return'(db) {
    const app = await phone().open();
    await app.connect();
    app.platform.requests = 0;
    await pause(500);
    assert.strictEqual(app.platform.requests, 0);

    app.store.addTask({ id: `${db}_e`, title: 'e' });
    await pause(500);
    assert.ok((await serverBoard()).tasks.some(t => t.id === `${db}_e`));
    assert.strictEqual(app.platform.requests, 1);

    const server = await new Device().open();
    server.store.updateTask(`${db}_e`, { title: 'edited elsewhere' });
    await server.sync();
    app.platform.wake();
    app.platform.wake();
    await pause(500);
    assert.strictEqual(app.task(`${db}_e`).title, 'edited elsewhere');
    assert.strictEqual(app.platform.requests, 2);
  },

  async 'the app does not retry when offline with nothing to send'() {
    const app = await phone().open();
    await app.connect();
    app.online = false;
    await app.sync();
    app.platform.requests = 0;
    await pause(500);
    assert.strictEqual(app.platform.requests, 0);
  },

  async 'the app retries unsent edits less and less often until they are sent'(db) {
    const app = await phone().open();
    await app.connect();
    app.online = false;
    app.store.addTask({ id: `${db}_r`, title: 'r' });
    await pause(1100);
    assert.deepStrictEqual(app.retryWaits.slice(0, 6), [15, 30, 60, 120, 300, 300]);
    app.online = true;
    await pause(500);
    assert.ok((await serverBoard()).tasks.some(t => t.id === `${db}_r`));
    app.platform.requests = 0;
    await pause(500);
    assert.strictEqual(app.platform.requests, 0);
  },

  async 'the app does not retry in the background'(db) {
    const app = await phone().open();
    await app.connect();
    app.online = false;
    app.store.addTask({ id: `${db}_g`, title: 'g' });
    await pause(320);
    app.platform.active = false;
    await pause(100);
    app.platform.requests = 0;
    app.online = true;
    await pause(400);
    assert.strictEqual(app.platform.requests, 0);
    app.platform.active = true;
    app.platform.wake();
    await pause(500);
    assert.ok((await serverBoard()).tasks.some(t => t.id === `${db}_g`));
  },

  async 'a browser sends nothing while idle, and syncs when it is used again'(db) {
    const [one, two] = await twoDevices(db);
    await pause(400);
    one.store.updateTask('a', { title: 'edited elsewhere' });
    await one.sync();
    two.requests = [];
    two.fire('click'); // Synced just now, so there is no need to check again
    two.focused = false;
    ['online', 'visibilitychange'].forEach(type => two.fire(type));
    await pause(500);
    assert.deepStrictEqual(two.requests, []);

    two.focused = true;
    ['visibilitychange', 'focus', 'click'].forEach(type => two.fire(type));
    await pause(500);
    assert.strictEqual(two.requests.length, 1);
    assert.strictEqual(two.task('a').title, 'edited elsewhere');

    for (const type of ['click', 'keydown']) {
      two.store.lastSyncTime -= 61000;
      two.fire(type);
      two.fire(type);
      await pause(500);
    }
    assert.strictEqual(two.requests.length, 3);
  },

  async 'a browser pauses retries without the focus and resumes with it'(db) {
    const [one] = await twoDevices(db);
    one.fastRetries = true;
    one.online = false;
    one.store.addTask({ id: 'd', title: 'd' });
    await pause(400);
    assert.deepStrictEqual(one.retryWaits.slice(0, 3), [15, 30, 60]);
    one.focused = false;
    await pause(50);
    one.requests = [];
    await pause(700);
    assert.deepStrictEqual(one.requests, []);

    one.retryWaits = [];
    one.focused = true;
    one.fire('focus');
    await pause(400);
    assert.strictEqual(one.retryWaits[0], 15);
    one.online = true;
    await pause(500);
    assert.ok((await serverBoard(db)).tasks.some(t => t.id === 'd'));
  },

  async 'an edit is sent once even if the focus is lost right after it'(db) {
    const [one] = await twoDevices(db);
    await pause(400);
    one.fastRetries = true;
    one.store.addTask({ id: 'd', title: 'd' });
    one.focused = false;
    await pause(500);
    assert.ok((await serverBoard(db)).tasks.some(t => t.id === 'd'));

    one.online = false;
    one.requests = [];
    one.store.addTask({ id: 'e', title: 'e' });
    await pause(700);
    assert.strictEqual(one.requests.length, 1);
    assert.deepStrictEqual(one.retryWaits, []);
  },

  async 'the server leaves out a board that has not changed'(db) {
    const [one] = await twoDevices(db);
    const { revision } = await serverBoard(db);
    const ask = async known => (await fetch(`${baseUrl}/api/board?db=${db}&ifRevision=${known}`)).json();
    assert.deepStrictEqual(await ask(revision), { unchanged: true, revision });
    assert.strictEqual((await ask('old')).tasks.length, 3);

    one.requests = [];
    assert.strictEqual(await one.sync(), true);
    assert.ok(one.requests[0].endsWith(`ifRevision=${revision}`));
    assert.deepStrictEqual(one.titles(), ['a', 'b', 'c']);
  },

  async 'the server ID stays the same'() {
    const ids = [];
    for (let i = 0; i < 2; i++) ids.push((await (await fetch(`${baseUrl}/api/health`)).json()).serverId);
    assert.ok(ids[0]);
    assert.strictEqual(ids[0], ids[1]);
  },

  async 'the server refuses a stale save and still accepts one without a revision'(db) {
    const { revision } = await serverBoard(db);
    assert.strictEqual((await put(db, { tasks: [{ id: 'a' }], baseRevision: revision })).status, 200);
    const stale = await put(db, { tasks: [], baseRevision: revision });
    assert.strictEqual(stale.status, 409);
    assert.strictEqual((await stale.json()).board.tasks.length, 1);
    assert.strictEqual((await put(db, { tasks: [] })).status, 200);
  }
};

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer().on('error', reject).listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-sync-'));
  fs.copyFileSync(path.join(__dirname, 'serve.py'), path.join(dir, 'serve.py'));
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  const server = spawn('python3', [path.join(dir, 'serve.py'), String(port)], { stdio: 'ignore' });
  let failed = 0;
  try {
    for (let i = 0; ; i++) {
      try {
        await fetch(`${baseUrl}/api/health`);
        break;
      } catch (e) {
        if (i > 50) throw new Error('serve.py did not start');
        await pause(100);
      }
    }
    let n = 0;
    for (const [name, run] of Object.entries(tests)) {
      n += 1;
      try {
        await run(`sync_test_${n}`);
        console.log(`  ✓ ${name}`);
      } catch (e) {
        failed += 1;
        console.log(`  ✗ ${name}`);
        console.error(`${name}\n${e.stack}\n`);
      }
    }
  } finally {
    server.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(failed ? 1 : 0);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
