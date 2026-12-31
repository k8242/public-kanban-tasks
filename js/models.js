/**
 * Kanban Models & Store (Python Backend Edition)
 * Features Server-Hosted Data Store with offline-first localStorage fallback,
 * multi-database management, and multi-device sync while the app is in use.
 */

const STORAGE_KEY = 'universal_kanban_data_v1';
const API_BASE = '/api/board';
const DATABASES_API_BASE = '/api/databases';
// A desktop window can keep the focus while nobody is there, so the first click or key
// press this long after the last sync checks for changes from other devices
const STALE_AFTER_MS = 60000;
const SAVE_DELAY_MS = 300;
// Waits between tries to send edits while the server can't be reached
const RETRY_DELAYS_MS = [15000, 30000, 60000, 120000, 300000];
const FETCH_TIMEOUT_MS = 15000;
const SAVE_TIMEOUT_MS = 30000;
const MAX_SYNC_ATTEMPTS = 6;

const TAG_PALETTE = [
  '#3b82f6', // blue
  '#10b981', // emerald
  '#f59e0b', // amber
  '#ef4444', // red
  '#8b5cf6', // purple
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#14b8a6', // teal
  '#f97316', // orange
  '#6366f1', // indigo
  '#84cc16', // lime
  '#64748b'  // slate
];

const DEFAULT_COLUMNS = [
  { id: 'backlog', title: 'Backlog', color: '#64748b', icon: '📥', showInBoard: true },
  { id: 'in_progress', title: 'In Progress', color: '#3b82f6', icon: '⚡', showInBoard: true },
  { id: 'in_review', title: 'In Review', color: '#eab308', icon: '🔍', showInBoard: true },
  { id: 'done', title: 'Done', color: '#22c55e', icon: '✅', showInBoard: true },
  { id: 'pending', title: 'Pending', color: '#f59e0b', icon: '⏳', showInBoard: false },
  { id: 'archive', title: 'Archive', color: '#475569', icon: '📦', showInBoard: false },
  { id: 'abandoned', title: 'Abandoned', color: '#64748b', icon: '🚫', showInBoard: false }
];

const INITIAL_TASKS = [
  {
    id: 'task-server-1',
    title: 'Server-Hosted Persistent Data Store',
    description: 'Store all columns and tasks in centralized backend JSON datastore with RESTful API for multi-device sync.',
    columnId: 'done',
    priority: 'urgent',
    dueDate: '2026-10-16',
    assignee: 'Backend Team',
    tags: ['server', 'storage', 'rest-api'],
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-10-16T14:30:00.000Z'
  },
  {
    id: 'task-1',
    title: 'Pinch-to-zoom Whole Tableau Gesture',
    description: 'Implement multi-touch pinch gesture on mobile to scale the entire Kanban board so all columns fit on phone and iPad screens.',
    columnId: 'done',
    priority: 'urgent',
    dueDate: '2026-10-15',
    assignee: 'Mobile Team',
    tags: ['mobile', 'gestures', 'ux'],
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-10-16T14:30:00.000Z'
  },
  {
    id: 'task-2',
    title: 'Text-Only Accessible View & Outline Editor',
    description: 'Support pure text rendering of all tasks and states with 2-way sync so users can edit or copy plain-text task lists.',
    columnId: 'done',
    priority: 'high',
    dueDate: '2026-10-16',
    assignee: 'Frontend Team',
    tags: ['accessibility', 'text-only', 'markdown'],
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-10-16T14:30:00.000Z'
  },
  {
    id: 'task-3',
    title: 'Tabular List View with Real-time State Changes',
    description: 'Render responsive data table of all tasks with sorting, filtering, and instant dropdown state transitions.',
    columnId: 'done',
    priority: 'high',
    dueDate: '2026-10-17',
    assignee: 'Data Team',
    tags: ['table', 'filtering', 'views'],
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-10-16T14:30:00.000Z'
  },
  {
    id: 'task-4',
    title: 'Responsive Breakpoints for Phone and iPad',
    description: 'Ensure smooth layout transitions between mobile phone portrait, iPad/tablet horizontal, and widescreen desktop.',
    columnId: 'in_progress',
    priority: 'high',
    dueDate: '2026-10-18',
    assignee: 'UI Architect',
    tags: ['responsive', 'ipad', 'css'],
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-10-16T14:30:00.000Z'
  },
  {
    id: 'task-5',
    title: 'One-Tap "Fit Tableau" Overview Mode',
    description: 'Calculate optimal zoom scale based on viewport dimensions to fit all columns cleanly in viewport.',
    columnId: 'in_progress',
    priority: 'medium',
    dueDate: '2026-10-19',
    assignee: 'UX Lead',
    tags: ['ux', 'zoom', 'canvas'],
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-10-16T14:30:00.000Z'
  },
  {
    id: 'task-6',
    title: 'Multi-Device Background Sync & Polling',
    description: 'Auto-sync updates across phone, tablet, and desktop clients via server-hosted datastore polling.',
    columnId: 'in_progress',
    priority: 'medium',
    dueDate: '2026-10-20',
    assignee: 'Fullstack Lead',
    tags: ['sync', 'realtime'],
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-10-16T14:30:00.000Z'
  },
  {
    id: 'task-7',
    title: 'Dark / High-Contrast Mode Toggle',
    description: 'Provide eye-friendly dark mode and crisp high-contrast theme for low-light mobile environments.',
    columnId: 'backlog',
    priority: 'low',
    dueDate: '2026-10-22',
    assignee: 'Design',
    tags: ['theme', 'dark-mode'],
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-10-16T14:30:00.000Z'
  }
];

class KanbanStore {
  constructor() {
    this.columns = [];
    this.tasks = [];
    this.tags = {};
    this.favoriteTags = {};
    this.trash = [];
    this.listeners = [];
    this.syncListeners = [];

    // Multi-Database State
    this.currentDb = 'default';
    this.databases = ['default', 'sample'];
    try {
      if (typeof localStorage !== 'undefined') {
        const savedList = localStorage.getItem('kanban_database_list');
        if (savedList) {
          const parsed = JSON.parse(savedList);
          if (Array.isArray(parsed) && parsed.length > 0) {
            this.databases = Array.from(new Set(['default', 'sample', ...parsed]));
          }
        }
        const savedDb = localStorage.getItem('kanban_active_db');
        if (savedDb) this.currentDb = savedDb.toLowerCase().replace(/[^a-z0-9_\-]/g, '') || 'default';
        if (!this.databases.includes(this.currentDb)) {
          this.databases.push(this.currentDb);
        }
      }
    } catch (e) {}

    // Sync State
    this.syncStatus = 'connecting'; // 'connecting' | 'synced' | 'saving' | 'local' | 'error'
    // Set by the Android app: where the server is, if any, and how to reach it
    this.platform = (typeof window !== 'undefined' && window.KanbanPlatform) || null;
    this.serverAvailable = this.isStandalone() ? false : null;
    this.lastUpdatedAt = null;
    this.saveTimeout = null;
    this.syncRecords = {};  // Per database: what the server last had, and whether we have unsent edits
    this.retryTimeout = null;
    this.failedTries = 0;
    this.lastSyncTime = 0;
    this.syncInFlight = {}; // Per database: the sync that is running now

    // Load fast from localStorage first
    this.loadFromLocalStorage(this.currentDb);

    // Then connect to server datastore
    this.initServerSync();
  }

  getStorageKey(dbName = this.currentDb) {
    const clean = (dbName || 'default').toLowerCase().replace(/[^a-z0-9_\-]/g, '') || 'default';
    return `kanban_board_${clean}`;
  }

  readStoredBoard(dbName) {
    if (typeof localStorage === 'undefined') return null;
    const cleanDb = this.cleanDbName(dbName);
    let raw = localStorage.getItem(this.getStorageKey(cleanDb));
    if (!raw && (cleanDb === 'default' || cleanDb === 'board')) {
      raw = localStorage.getItem(STORAGE_KEY); // Key used before multi-database support
    }
    try {
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.warn('LocalStorage error, ignoring stored board', e);
      return null;
    }
  }

  cleanDbName(dbName) {
    return (dbName || 'default').toLowerCase().replace(/[^a-z0-9_\-]/g, '') || 'default';
  }

  loadFromLocalStorage(dbName = this.currentDb) {
    const cleanDb = this.cleanDbName(dbName);
    this.getSyncRecord(cleanDb); // Capture the synced state before anything edits it
    const stored = this.readStoredBoard(cleanDb);
    if (stored) {
      this.applyBoard(this.normalizeBoard(stored));
      this.lastUpdatedAt = stored.updatedAt || new Date().toISOString();
      return;
    }
    this.columns = JSON.parse(JSON.stringify(DEFAULT_COLUMNS));
    this.tasks = (cleanDb === 'sample') ? INITIAL_TASKS.map(t => this.normalizeTask(t)) : [];
    this.tags = {};
    this.favoriteTags = {};
    this.trash = [];
    this.lastUpdatedAt = new Date().toISOString();
  }

  /** Return a complete board from stored or server data, filling in anything missing. */
  normalizeBoard(data) {
    const isMap = value => value && typeof value === 'object' && !Array.isArray(value);
    const columns = Array.isArray(data.columns) && data.columns.length > 0 ? [...data.columns] : [...DEFAULT_COLUMNS];
    ['pending', 'archive', 'abandoned'].forEach(id => {
      if (!columns.some(c => c.id === id)) columns.push(DEFAULT_COLUMNS.find(c => c.id === id));
    });
    const trash = this.withoutExpiredTrash((Array.isArray(data.trash) ? data.trash : []).map(t => this.normalizeTask(t)));
    const trashIds = new Set(trash.map(t => t.id));
    return {
      columns: JSON.parse(JSON.stringify(columns)),
      // A task in the trash must not come back as an active task
      tasks: (Array.isArray(data.tasks) ? data.tasks : []).filter(t => !trashIds.has(t.id)).map(t => this.normalizeTask(t)),
      tags: isMap(data.tags) ? { ...data.tags } : {},
      favoriteTags: isMap(data.favoriteTags) ? { ...data.favoriteTags } : {},
      trash
    };
  }

  applyBoard(board) {
    this.columns = board.columns;
    this.tasks = board.tasks;
    this.tags = board.tags;
    this.favoriteTags = board.favoriteTags;
    this.trash = board.trash;
  }

  getBoard() {
    return {
      columns: this.columns,
      tasks: this.tasks,
      tags: this.tags,
      favoriteTags: this.favoriteTags,
      trash: this.trash
    };
  }

  normalizeTask(task) {
    const now = new Date().toISOString();
    let existingCreatedAt = null;
    if (this.tasks && Array.isArray(this.tasks) && task && task.id) {
      const existing = this.tasks.find(t => t && t.id === task.id);
      if (existing && existing.createdAt) {
        existingCreatedAt = existing.createdAt;
      }
    }
    const createdAt = task.createdAt || existingCreatedAt || now;
    return {
      id: task.id || ('task-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4)),
      title: task.title ? task.title.trim() : 'Untitled Task',
      description: task.description ? task.description.trim() : '',
      isMarkdown: Boolean(task.isMarkdown),
      columnId: task.columnId || (this.columns[0] ? this.columns[0].id : 'backlog'),
      priority: task.priority || 'medium',
      dueDate: task.dueDate || '',
      assignee: task.assignee ? task.assignee.trim() : '',
      tags: Array.isArray(task.tags) ? task.tags : (task.tags ? task.tags.split(',').map(s => s.trim()).filter(Boolean) : []),
      url: task.url ? task.url.trim() : '',
      createdAt: createdAt,
      updatedAt: task.updatedAt || createdAt,
      completedAt: task.completedAt || null,
      abandonedAt: task.abandonedAt || null,
      deletedAt: task.deletedAt || null,
      repeat: typeof task.repeat === 'object' && task.repeat ? task.repeat : { type: (typeof task.repeat === 'string' ? task.repeat : 'none') },
      completionHistory: Array.isArray(task.completionHistory) ? [...task.completionHistory].sort() : []
    };
  }

  saveToLocalStorage() {
    this.storeBoard(this.currentDb, this.getBoard(), this.lastUpdatedAt);
  }

  storeBoard(dbName, board, updatedAt) {
    if (typeof localStorage === 'undefined') return;
    const cleanDb = this.cleanDbName(dbName);
    try {
      localStorage.setItem(this.getStorageKey(cleanDb), JSON.stringify({ version: 1, database: cleanDb, ...board, updatedAt }));
      // The old key held a duplicate of this board. Free the space for the sync record.
      if (cleanDb === 'default') localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.error('LocalStorage save error', e);
    }
  }

  /** True in the Android app when it keeps all data on the phone. */
  isStandalone() {
    return Boolean(this.platform) && !this.platform.serverUrl;
  }

  /** `fetch` for the server API. The app sends it natively, as pages can't call plain HTTP. */
  async apiFetch(endpoint, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
    if (this.isStandalone()) throw new Error('No server is set up');
    if (this.platform) return this.platform.request(endpoint, options, timeoutMs);

    // Guarantee the request never hangs if the server is unreachable
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      return await fetch(endpoint, controller ? { ...options, signal: controller.signal } : options);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  getApiEndpoint(customPath = '/api/board', includeDb = true) {
    let base = customPath;
    if (this.platform) {
      base = `${this.platform.serverUrl}${customPath}`;
    } else if (typeof window !== 'undefined' && window.location) {
      if (!window.location.protocol.startsWith('http')) {
        base = `http://localhost:8080${customPath}`;
      }
    } else {
      base = `http://localhost:8080${customPath}`;
    }
    if (includeDb && this.currentDb) {
      const sep = base.includes('?') ? '&' : '?';
      return `${base}${sep}db=${encodeURIComponent(this.currentDb)}`;
    }
    return base;
  }

  // ---------------------------------------------------------------------------
  // Server sync
  //
  // Each database has a sync record: the server `revision` this device last saw, the
  // board at that revision (`base`), and whether there are edits the server does not
  // have (`dirty`). The record is stored with the board, so unsent edits survive a
  // reload and are merged with the server's copy once it can be reached.
  // ---------------------------------------------------------------------------

  getSyncRecordKey(dbName) {
    return `kanban_sync_${this.cleanDbName(dbName)}`;
  }

  getSyncRecord(dbName = this.currentDb) {
    const cleanDb = this.cleanDbName(dbName);
    if (this.syncRecords[cleanDb]) return this.syncRecords[cleanDb];

    let saved = null;
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(this.getSyncRecordKey(cleanDb)) : null;
      saved = raw ? JSON.parse(raw) : null;
    } catch (e) {}

    const record = { revision: null, updatedAt: null, base: null, dirty: false, edits: 0 };
    const stored = this.readStoredBoard(cleanDb);
    if (saved) {
      record.revision = saved.revision || null;
      record.updatedAt = saved.updatedAt || null;
      record.dirty = Boolean(saved.dirty);
      record.preferRemote = Boolean(saved.preferRemote);
      // While there are no unsent edits, the stored board is the base
      record.base = record.dirty ? (saved.base || null) : stored;
    } else if (stored) {
      // Saved by a version without sync records, which could strand offline edits
      record.unknownSince = stored.updatedAt || null;
    }
    this.syncRecords[cleanDb] = record;
    return record;
  }

  saveSyncRecord(dbName) {
    if (typeof localStorage === 'undefined') return;
    const { revision, updatedAt, dirty, base, preferRemote } = this.getSyncRecord(dbName);
    const key = this.getSyncRecordKey(dbName);
    try {
      localStorage.setItem(key, JSON.stringify({ revision, updatedAt, dirty, preferRemote, base: dirty ? base : null }));
    } catch (e) {
      console.warn('Not enough local storage for the full sync record', e);
      try {
        // Without a revision and base, the next sync keeps everything from both sides
        localStorage.setItem(key, JSON.stringify({ revision: null, updatedAt: null, dirty, base: null }));
      } catch (e2) {
        console.error('LocalStorage save error', e2);
      }
    }
  }

  /** Record an edit. Call before storing the edited board. */
  markDirty(dbName = this.currentDb) {
    const record = this.getSyncRecord(dbName);
    record.edits += 1;
    if (!record.dirty) {
      record.dirty = true;
      this.saveSyncRecord(dbName);
    }
    // The server may be back by now, and no timer would notice
    if (this.serverAvailable === false) this.requestSync();
  }

  isCurrentDb(dbName) {
    return this.cleanDbName(dbName) === this.cleanDbName(this.currentDb);
  }

  readBoard(dbName) {
    return this.isCurrentDb(dbName) ? this.getBoard() : this.normalizeBoard(this.readStoredBoard(dbName) || {});
  }

  writeBoard(dbName, board, updatedAt) {
    if (this.isCurrentDb(dbName)) {
      this.applyBoard(board);
      this.lastUpdatedAt = updatedAt;
      this.saveToLocalStorage();
      this.notify();
    } else {
      this.storeBoard(dbName, board, updatedAt);
    }
  }

  async initServerSync() {
    this.watchForUse();
    await this.syncAll();
    this.notify();
  }

  /**
   * Sync when someone starts using the app. There is no timer while it is idle. Other
   * syncs follow an edit or a request, and retries run only while there are unsent edits.
   */
  watchForUse() {
    const sync = () => this.requestSync();
    if (this.platform) {
      this.platform.onWake(sync);
      return;
    }
    if (typeof document === 'undefined' || !window.addEventListener) return;
    window.addEventListener('focus', sync);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    // Not `pointerdown`, because new data arriving then could interrupt a drag
    ['click', 'keydown'].forEach(type => window.addEventListener(type, () => {
      if (Date.now() - this.lastSyncTime > STALE_AFTER_MS) this.requestSync();
    }, true));
  }

  /**
   * True while the app or browser window has the focus. Being visible is not enough: a
   * window can stay visible beside another one all day without being used.
   */
  isInUse() {
    if (this.platform) return this.platform.isActive();
    if (typeof document === 'undefined') return true;
    return document.visibilityState === 'visible' && document.hasFocus();
  }

  /** Sync shortly if the app is in use. Calls close together result in one sync. */
  requestSync() {
    if (this.isStandalone() || !this.isInUse()) return;
    this.failedTries = 0;
    this.setRetryTimer(SAVE_DELAY_MS);
  }

  /** Try again later if there are unsent edits, waiting longer each time. */
  scheduleRetry() {
    if (!this.isInUse() || !this.hasUnsentEdits()) return;
    this.setRetryTimer(RETRY_DELAYS_MS[Math.min(this.failedTries, RETRY_DELAYS_MS.length - 1)]);
    this.failedTries += 1;
  }

  setRetryTimer(delay) {
    if (this.retryTimeout !== null) clearTimeout(this.retryTimeout);
    this.retryTimeout = setTimeout(() => {
      this.retryTimeout = null;
      // Otherwise wait until the app is used again, which calls requestSync()
      if (this.isInUse()) this.syncAll();
    }, delay);
  }

  hasUnsentEdits() {
    return [...new Set([this.currentDb, ...this.databases])].some(db => this.getSyncRecord(db).dirty);
  }

  /** Sync the open database, plus any other database with unsent edits. */
  async syncAll() {
    if (this.isStandalone()) {
      this.showOfflineStatus();
      return false;
    }
    const wasOnline = this.serverAvailable;
    if (!(await this.syncDatabase(this.currentDb))) return false;
    if (!wasOnline) await this.listDatabases();
    for (const db of [...this.databases]) {
      if (!this.isCurrentDb(db) && this.getSyncRecord(db).dirty) await this.syncDatabase(db);
    }
    return true;
  }

  /**
   * Start or stop using a server, after `platform.serverUrl` has changed.
   * `serverId` names the server's data, so that reaching the same server at another
   * address continues where it left off, and a different server gets a full merge.
   */
  async changeServer(serverId = null) {
    if (this.saveTimeout !== null) {
      clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
    }
    this.saveToLocalStorage();
    if (this.retryTimeout !== null) {
      clearTimeout(this.retryTimeout);
      this.retryTimeout = null;
    }
    if (this.isStandalone()) {
      this.serverAvailable = false;
      this.showOfflineStatus();
      return true;
    }
    if (localStorage.getItem('kanban_server_id') !== serverId) {
      this.databases.forEach(db => this.startSyncFromScratch(db));
      localStorage.setItem('kanban_server_id', serverId);
    }
    this.serverAvailable = null;
    this.setSyncStatus('connecting', 'Connecting to Server...');
    const synced = await this.syncAll();
    this.notify();
    return synced;
  }

  /** Forget what an earlier server had. Tasks on this device will be added to the new one. */
  startSyncFromScratch(dbName) {
    const stored = this.readStoredBoard(dbName);
    const hasTasks = Boolean(stored) && [stored.tasks, stored.trash].some(list => Array.isArray(list) && list.length > 0);
    this.syncRecords[this.cleanDbName(dbName)] = {
      revision: null, updatedAt: null, base: null, dirty: hasTasks, preferRemote: true, edits: 0
    };
    this.saveSyncRecord(dbName);
  }

  async fetchFromServer() {
    if (this.isStandalone()) return this.syncAll();
    this.setSyncStatus('connecting', 'Connecting to Server...');
    return this.syncDatabase(this.currentDb);
  }

  scheduleServerSave() {
    this.setSyncStatus('saving', 'Saving to Server... 🔄');
    if (this.saveTimeout !== null) clearTimeout(this.saveTimeout);
    const targetDb = this.currentDb;
    this.saveTimeout = setTimeout(() => {
      this.saveTimeout = null;
      this.syncDatabase(targetDb);
    }, SAVE_DELAY_MS);
  }

  /** Send any pending edits to a database that is about to be closed. */
  flushCurrentDatabase() {
    if (this.saveTimeout !== null) {
      clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
    }
    this.saveToLocalStorage();
    if (this.getSyncRecord().dirty && this.serverAvailable !== false) this.syncDatabase(this.currentDb);
  }

  /**
   * Exchange changes with the server. Resolves to true once both have the same board.
   * Only one sync runs per database; a call made during one makes it run again.
   */
  syncDatabase(dbName = this.currentDb) {
    if (this.isStandalone()) return Promise.resolve(false);
    const cleanDb = this.cleanDbName(dbName);
    const running = this.syncInFlight[cleanDb];
    if (running) {
      running.again = true;
      return running.promise;
    }
    const state = { again: false };
    this.syncInFlight[cleanDb] = state;
    state.promise = (async () => {
      try {
        let synced;
        do {
          state.again = false;
          synced = await this.runSync(cleanDb);
        } while (synced && state.again);
        return synced;
      } finally {
        delete this.syncInFlight[cleanDb];
      }
    })();
    return state.promise;
  }

  async runSync(dbName) {
    if (typeof fetch === 'undefined') return false;
    this.lastSyncTime = Date.now();
    const record = this.getSyncRecord(dbName);
    const wasDeleted = () => this.syncRecords[dbName] !== record;
    try {
      for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt++) {
        if (!record.dirty || !record.revision) {
          const { data } = await this.requestBoard(dbName, null, record.revision);
          if (wasDeleted()) return false;
          const unchanged = data.revision ? data.revision === record.revision : data.updatedAt === record.updatedAt;
          if (!unchanged) this.integrateRemote(dbName, data);
          if (!record.dirty) return this.finishSync(dbName);
        }

        const edits = record.edits;
        const sent = JSON.stringify(this.readBoard(dbName));
        const payload = { ...JSON.parse(sent), database: dbName };
        if (record.revision) payload.baseRevision = record.revision;
        const { conflict, data } = await this.requestBoard(dbName, payload);
        if (wasDeleted()) return false;
        if (conflict) {
          this.integrateRemote(dbName, data.board);
          continue;
        }
        record.revision = data.revision || null;
        record.updatedAt = data.updatedAt || null;
        record.base = JSON.parse(sent);
        record.dirty = record.edits !== edits; // Edited again while the save was in flight
        this.saveSyncRecord(dbName);
        if (!record.dirty) return this.finishSync(dbName);
      }
      throw new Error('Board kept changing during sync');
    } catch (err) {
      const reason = err.name === 'AbortError' ? 'Connection timed out' : err.message;
      console.warn(`[Kanban Datastore] Sync failed for [${dbName}] (${reason}). Changes stay on this device until the next try.`);
      this.serverAvailable = false;
      if (this.isCurrentDb(dbName)) {
        if (err.isServerError) this.setSyncStatus('error', 'Server Sync Error ⚠️');
        else this.showOfflineStatus();
      }
      this.scheduleRetry();
      return false;
    }
  }

  finishSync(dbName) {
    this.serverAvailable = true;
    this.failedTries = 0;
    if (this.isCurrentDb(dbName)) this.setSyncStatus('synced', 'Synced with Server 🟢');
    return true;
  }

  /** Fetch a board, or save one when `payload` is given. */
  async requestBoard(dbName, payload = null, knownRevision = null) {
    let endpoint = `${this.getApiEndpoint(API_BASE, false)}?db=${encodeURIComponent(dbName)}`;
    // The server then leaves out the board if it is still the same
    if (knownRevision) endpoint += `&ifRevision=${encodeURIComponent(knownRevision)}`;
    const options = payload
      ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
      : { headers: { 'Accept': 'application/json' }, cache: 'no-cache' };
    const res = await this.apiFetch(endpoint, options, payload ? SAVE_TIMEOUT_MS : FETCH_TIMEOUT_MS);
    const conflict = Boolean(payload) && res.status === 409;
    if (!res.ok && !conflict) {
      const error = new Error(`Server returned HTTP ${res.status}`);
      error.isServerError = true;
      throw error;
    }
    const data = await res.json();
    if (knownRevision && data.unchanged && data.revision === knownRevision) return { conflict, data };
    const board = conflict ? data.board : data;
    if (!payload || conflict) {
      const sameDb = board && this.cleanDbName(board.database).replace(/^board$/, 'default') === dbName.replace(/^board$/, 'default');
      if (!board || !Array.isArray(board.tasks) || !sameDb) throw new Error('Invalid board received from server');
    }
    return { conflict, data };
  }

  /** Bring a newer server board into this device's copy, merging any unsent edits. */
  integrateRemote(dbName, remote) {
    const record = this.getSyncRecord(dbName);
    if (record.unknownSince && Date.parse(record.unknownSince) > Date.parse(remote.updatedAt)) {
      record.dirty = true;
    }
    delete record.unknownSince;

    const remoteBoard = this.normalizeBoard(remote);
    const base = JSON.parse(JSON.stringify(remoteBoard));
    const next = record.dirty
      ? KanbanSync.mergeBoards(record.base && this.normalizeBoard(record.base), this.normalizeBoard(this.readBoard(dbName)), remoteBoard, Boolean(record.preferRemote))
      : remoteBoard;

    // Store the board first: if the app closes in between, merging again is harmless
    this.writeBoard(dbName, next, remote.updatedAt || new Date().toISOString());
    record.base = base;
    record.preferRemote = false;
    record.revision = remote.revision || null;
    record.updatedAt = remote.updatedAt || null;
    this.saveSyncRecord(dbName);
  }

  save(immediate = false) {
    this.lastUpdatedAt = new Date().toISOString();
    this.markDirty();
    this.saveToLocalStorage();
    this.notify();

    if (this.serverAvailable === false) {
      // The periodic sync, or a retry in the app, sends this once the server is back
      this.showOfflineStatus();
    } else if (immediate) {
      if (this.saveTimeout !== null) {
        clearTimeout(this.saveTimeout);
        this.saveTimeout = null;
      }
      this.setSyncStatus('saving', 'Saving to Server... 🔄');
      this.syncDatabase(this.currentDb);
    } else {
      this.scheduleServerSave();
    }
  }

  setSyncStatus(status, message) {
    this.syncStatus = status;
    this.syncMessage = message || this.getSyncMessage();
    this.syncListeners.forEach(fn => fn(this.syncStatus, this.syncMessage));
  }

  showOfflineStatus() {
    this.setSyncStatus('local');
  }

  onSyncChange(fn) {
    this.syncListeners.push(fn);
    fn(this.syncStatus, this.syncMessage || this.getSyncMessage());
  }

  getSyncMessage() {
    switch (this.syncStatus) {
      case 'synced': return 'Server Datastore Synced 🟢';
      case 'saving': return 'Saving to Server... 🔄';
      case 'connecting': return 'Connecting to Server...';
      case 'local': return this.isStandalone() ? 'On this phone only 📱' : 'Offline, saved on this device 🟡';
      case 'error': return 'Server Sync Error ⚠️';
      default: return '';
    }
  }

  async resetToDefaults() {
    this.columns = JSON.parse(JSON.stringify(DEFAULT_COLUMNS));
    this.tasks = JSON.parse(JSON.stringify(INITIAL_TASKS)).map(t => this.normalizeTask(t));
    this.save();
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  notify() {
    this.listeners.forEach(fn => fn(this));
  }

  getTasksByColumn(columnId) {
    return this.tasks.filter(t => t.columnId === columnId);
  }

  getTask(id) {
    return this.tasks.find(t => t.id === id);
  }

  addTask(taskData) {
    const now = new Date().toISOString();
    const newTask = {
      id: taskData.id || ('task-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4)),
      title: taskData.title ? taskData.title.trim() : 'Untitled Task',
      description: taskData.description ? taskData.description.trim() : '',
      isMarkdown: Boolean(taskData.isMarkdown),
      columnId: taskData.columnId || (this.columns[0] ? this.columns[0].id : 'backlog'),
      priority: taskData.priority || 'medium',
      dueDate: taskData.dueDate || '',
      assignee: taskData.assignee ? taskData.assignee.trim() : '',
      tags: Array.isArray(taskData.tags) ? taskData.tags : (taskData.tags ? taskData.tags.split(',').map(s => s.trim()).filter(Boolean) : []),
      url: taskData.url ? taskData.url.trim() : '',
      createdAt: taskData.createdAt || now,
      updatedAt: taskData.updatedAt || now,
      repeat: typeof taskData.repeat === 'object' && taskData.repeat ? taskData.repeat : { type: (typeof taskData.repeat === 'string' ? taskData.repeat : 'none') },
      completionHistory: Array.isArray(taskData.completionHistory) ? [...taskData.completionHistory].sort() : []
    };
    this.tasks.push(newTask);
    this.save();
    return newTask;
  }

  updateTask(id, updates) {
    const index = this.tasks.findIndex(t => t.id === id);
    if (index === -1) return null;
    
    // Explicitly protect createdAt: creation time must NEVER be modified through any edit action
    const originalCreatedAt = this.tasks[index].createdAt || new Date().toISOString();
    delete updates.createdAt;

    const currentTask = this.tasks[index];
    const isRepeating = (updates.repeat && updates.repeat.type && updates.repeat.type !== 'none') ||
      (!updates.repeat && currentTask.repeat && currentTask.repeat.type && currentTask.repeat.type !== 'none');

    if (updates.columnId === 'done') {
      const today = new Date().toISOString().slice(0, 10);
      let history = Array.isArray(updates.completionHistory)
        ? updates.completionHistory
        : (Array.isArray(currentTask.completionHistory) ? [...currentTask.completionHistory] : []);
      if (!history.includes(today)) {
        history.push(today);
      }
      history.sort();
      updates.completionHistory = history;
      updates.completedAt = updates.completedAt || currentTask.completedAt || new Date().toISOString();

      if (isRepeating) {
        const repConfig = updates.repeat || currentTask.repeat;
        const dueRef = updates.dueDate !== undefined ? updates.dueDate : currentTask.dueDate;
        const nextDue = this.computeNextDueDate(repConfig, dueRef);
        updates.dueDate = nextDue;
        updates.columnId = 'pending'; // Resurrect back into Pending!
        if (typeof window !== 'undefined' && window.kanbanApp && window.kanbanApp.showNotification) {
          window.kanbanApp.showNotification(`🔁 Recurring task completed! Resurrected into Pending with next due date: ${nextDue}`);
        }
      }
    } else if (updates.columnId && updates.columnId !== 'done' && currentTask.columnId === 'done') {
      updates.completedAt = null;
    }

    if (updates.columnId === 'abandoned') {
      updates.abandonedAt = updates.abandonedAt || currentTask.abandonedAt || new Date().toISOString();
    } else if (updates.columnId && updates.columnId !== 'abandoned' && currentTask.columnId === 'abandoned') {
      updates.abandonedAt = null;
    }

    if (typeof updates.tags === 'string') {
      updates.tags = updates.tags.split(',').map(s => s.trim()).filter(Boolean);
    }
    if (updates.url !== undefined) {
      updates.url = updates.url ? updates.url.trim() : '';
    }
    if (updates.repeat !== undefined) {
      updates.repeat = typeof updates.repeat === 'object' && updates.repeat ? updates.repeat : { type: (typeof updates.repeat === 'string' ? updates.repeat : 'none') };
    }
    if (updates.completionHistory !== undefined && Array.isArray(updates.completionHistory)) {
      updates.completionHistory = [...updates.completionHistory].sort();
    }
    updates.updatedAt = new Date().toISOString();

    this.tasks[index] = { ...this.tasks[index], ...updates, createdAt: originalCreatedAt };
    this.save();
    return this.tasks[index];
  }

  getTaskCompletionDate(task) {
    if (!task) return null;
    if (task.completedAt) {
      return String(task.completedAt).slice(0, 10);
    }
    if (Array.isArray(task.completionHistory) && task.completionHistory.length > 0) {
      const valid = task.completionHistory.filter(Boolean).sort();
      if (valid.length > 0) return valid[valid.length - 1];
    }
    if ((task.columnId === 'done' || task.columnId === 'archive') && task.updatedAt) {
      return String(task.updatedAt).slice(0, 10);
    }
    return null;
  }

  getTaskAbandonedDate(task) {
    if (!task) return null;
    if (task.abandonedAt) {
      return String(task.abandonedAt).slice(0, 10);
    }
    if (task.columnId === 'abandoned' && task.updatedAt) {
      return String(task.updatedAt).slice(0, 10);
    }
    return null;
  }

  computeNextDueDate(repeat, currentDueDate) {
    const todayStr = new Date().toISOString().slice(0, 10);
    let base = currentDueDate ? new Date(currentDueDate + 'T00:00:00') : new Date();
    if (isNaN(base.getTime())) base = new Date();

    const next = new Date(base.getTime());
    const repeatType = (typeof repeat === 'object' ? repeat.type : repeat) || 'weekly';

    if (repeatType === 'weekly') {
      next.setDate(next.getDate() + 7);
      while (next.toISOString().slice(0, 10) <= todayStr) {
        next.setDate(next.getDate() + 7);
      }
    } else if (repeatType === 'monthly') {
      next.setMonth(next.getMonth() + 1);
      while (next.toISOString().slice(0, 10) <= todayStr) {
        next.setMonth(next.getMonth() + 1);
      }
    } else if (repeatType === 'annually') {
      next.setFullYear(next.getFullYear() + 1);
      while (next.toISOString().slice(0, 10) <= todayStr) {
        next.setFullYear(next.getFullYear() + 1);
      }
    }
    return next.toISOString().slice(0, 10);
  }

  moveTask(id, targetColumnId, newIndex = null) {
    const taskIndex = this.tasks.findIndex(t => t.id === id);
    if (taskIndex === -1) return;
    const task = this.tasks[taskIndex];

    // Recurring task completion check: auto-save completion history & resurrect with next due date into Pending!
    if (targetColumnId === 'done' && task.repeat && task.repeat.type && task.repeat.type !== 'none') {
      const today = new Date().toISOString().slice(0, 10);
      if (!Array.isArray(task.completionHistory)) task.completionHistory = [];
      if (!task.completionHistory.includes(today)) {
        task.completionHistory.push(today);
      }
      task.completionHistory.sort();
      task.completedAt = new Date().toISOString();

      const nextDue = this.computeNextDueDate(task.repeat, task.dueDate);
      task.dueDate = nextDue;
      task.columnId = 'pending'; // Resurrect back into Pending!
      task.updatedAt = new Date().toISOString();

      if (typeof window !== 'undefined' && window.kanbanApp && window.kanbanApp.showNotification) {
        window.kanbanApp.showNotification(`🔁 Recurring task completed! Resurrected into Pending with next due date: ${nextDue}`);
      }
    } else {
      if (targetColumnId === 'done') {
        const today = new Date().toISOString().slice(0, 10);
        task.completedAt = task.completedAt || new Date().toISOString();
        if (!Array.isArray(task.completionHistory)) task.completionHistory = [];
        if (!task.completionHistory.includes(today)) {
          task.completionHistory.push(today);
        }
        task.completionHistory.sort();
      } else if (task.columnId === 'done' && targetColumnId !== 'done') {
        task.completedAt = null;
      }
      if (targetColumnId === 'abandoned') {
        task.abandonedAt = task.abandonedAt || new Date().toISOString();
      } else if (task.columnId === 'abandoned' && targetColumnId !== 'abandoned') {
        task.abandonedAt = null;
      }
      task.columnId = targetColumnId;
      task.updatedAt = new Date().toISOString();
    }

    if (newIndex !== null) {
      this.tasks.splice(taskIndex, 1);
      const otherTargetTasks = this.tasks.filter(t => t.columnId === targetColumnId);
      const insertBeforeTask = otherTargetTasks[newIndex];
      if (insertBeforeTask) {
        const destIndex = this.tasks.indexOf(insertBeforeTask);
        this.tasks.splice(destIndex, 0, task);
      } else {
        this.tasks.push(task);
      }
    }
    this.save();
  }

  deleteTask(id) {
    const taskIndex = this.tasks.findIndex(t => t.id === id);
    if (taskIndex !== -1) {
      const task = this.tasks[taskIndex];
      this.tasks.splice(taskIndex, 1);
      task.deletedAt = new Date().toISOString();
      if (!this.trash) this.trash = [];
      this.trash = this.trash.filter(t => t.id !== id);
      this.trash.unshift(task);
      this.save(true);
      return task;
    }
    return null;
  }

  restoreTask(id) {
    if (!this.trash) return null;
    const trashIndex = this.trash.findIndex(t => t.id === id);
    if (trashIndex === -1) return null;

    const task = this.trash.splice(trashIndex, 1)[0];
    delete task.deletedAt;
    task.updatedAt = new Date().toISOString();
    
    // Verify target column exists, else fallback to first column
    if (!this.columns.some(c => c.id === task.columnId)) {
      task.columnId = this.columns[0] ? this.columns[0].id : 'backlog';
    }

    this.tasks.push(task);
    this.save(true);
    return task;
  }

  permanentlyDeleteTask(id) {
    if (!this.trash) return;
    this.trash = this.trash.filter(t => t.id !== id);
    this.save(true);
  }

  emptyTrash() {
    this.trash = [];
    this.save();
  }

  purgeTrash(maxAgeDays = 30) {
    if (!this.trash || !this.trash.length) return 0;
    const initialLen = this.trash.length;
    this.trash = this.withoutExpiredTrash(this.trash, maxAgeDays);
    return initialLen - this.trash.length;
  }

  withoutExpiredTrash(trash, maxAgeDays = 30) {
    const cutoff = Date.now() - (maxAgeDays * 24 * 60 * 60 * 1000);
    return trash.filter(t => !t.deletedAt || new Date(t.deletedAt).getTime() > cutoff);
  }

  getTagColor(tag) {
    if (!tag) return '#3b82f6';
    const rawTag = tag.replace(/^#/, '').trim();
    if (!rawTag) return '#3b82f6';
    const cleanLower = rawTag.toLowerCase();

    if (this.tags) {
      if (this.tags[rawTag]) return this.tags[rawTag];
      const existingKey = Object.keys(this.tags).find(k => k.toLowerCase() === cleanLower);
      if (existingKey) return this.tags[existingKey];
    }

    // Deterministic palette selection
    let hash = 0;
    for (let i = 0; i < cleanLower.length; i++) {
      hash = cleanLower.charCodeAt(i) + ((hash << 5) - hash);
    }
    const color = TAG_PALETTE[Math.abs(hash) % TAG_PALETTE.length];
    if (!this.tags) this.tags = {};
    this.tags[rawTag] = color;
    return color;
  }

  setTagColor(tag, color) {
    if (!tag || !color) return;
    const rawTag = tag.replace(/^#/, '').trim();
    const cleanLower = rawTag.toLowerCase();
    if (!this.tags) this.tags = {};
    const existingKey = Object.keys(this.tags).find(k => k.toLowerCase() === cleanLower) || rawTag;
    this.tags[existingKey] = color;
    this.save();
  }

  renameTag(oldName, newName) {
    if (!oldName || !newName) return;
    const rawOld = oldName.replace(/^#/, '').trim();
    const rawNew = newName.replace(/^#/, '').trim();
    const oldLower = rawOld.toLowerCase();
    const newLower = rawNew.toLowerCase();
    if (oldLower === newLower && rawOld === rawNew) return;

    if (!this.tags) this.tags = {};
    const existingOldKey = Object.keys(this.tags).find(k => k.toLowerCase() === oldLower) || rawOld;
    const color = this.tags[existingOldKey] || this.getTagColor(rawOld);
    delete this.tags[existingOldKey];
    this.tags[rawNew] = color;

    // Rename across all tasks
    this.tasks.forEach(task => {
      if (Array.isArray(task.tags)) {
        task.tags = task.tags.map(t => {
          return t.replace(/^#/, '').trim().toLowerCase() === oldLower ? rawNew : t;
        });
      }
    });

    if (this.favoriteTags) {
      const favKey = Object.keys(this.favoriteTags).find(k => k.toLowerCase() === oldLower);
      if (favKey) {
        delete this.favoriteTags[favKey];
        this.favoriteTags[rawNew] = true;
      }
    }

    this.save();
  }

  deleteTag(tag) {
    if (!tag) return;
    const cleanLower = tag.replace(/^#/, '').trim().toLowerCase();
    if (this.tags) {
      const keysToDelete = Object.keys(this.tags).filter(k => k.toLowerCase() === cleanLower);
      keysToDelete.forEach(k => delete this.tags[k]);
    }
    if (this.favoriteTags) {
      const favKeys = Object.keys(this.favoriteTags).filter(k => k.toLowerCase() === cleanLower);
      favKeys.forEach(k => delete this.favoriteTags[k]);
    }
    this.tasks.forEach(task => {
      if (Array.isArray(task.tags)) {
        task.tags = task.tags.filter(t => t.replace(/^#/, '').trim().toLowerCase() !== cleanLower);
      }
    });
    this.save(true);
  }

  isFavoriteTag(tag) {
    if (!tag || !this.favoriteTags) return false;
    const cleanLower = tag.replace(/^#/, '').trim().toLowerCase();
    return Object.keys(this.favoriteTags || {}).some(k => k.toLowerCase() === cleanLower && this.favoriteTags[k]);
  }

  toggleFavoriteTag(tag) {
    if (!tag) return false;
    const rawTag = tag.replace(/^#/, '').trim();
    const cleanLower = rawTag.toLowerCase();
    if (!this.favoriteTags) this.favoriteTags = {};
    const existingKey = Object.keys(this.favoriteTags).find(k => k.toLowerCase() === cleanLower);
    if (existingKey) {
      delete this.favoriteTags[existingKey];
      this.save();
      return false;
    } else {
      this.favoriteTags[rawTag] = true;
      this.save();
      return true;
    }
  }

  exportJson() {
    return JSON.stringify({
      version: 1,
      database: this.currentDb || 'default',
      exportedAt: new Date().toISOString(),
      columns: this.columns,
      tasks: this.tasks,
      tags: this.tags,
      favoriteTags: this.favoriteTags,
      trash: this.trash
    }, null, 2);
  }

  async switchDatabase(dbName, forceReload = false, skipPush = false) {
    if (!dbName) return;
    const cleanName = dbName.toLowerCase().replace(/[^a-z0-9_\-]/g, '') || 'default';
    if (this.currentDb === cleanName && !forceReload) return;

    // 1. Save the database being closed, unless it was just deleted
    if (skipPush) {
      if (this.saveTimeout !== null) {
        clearTimeout(this.saveTimeout);
        this.saveTimeout = null;
      }
    } else if (this.databases.includes(this.currentDb)) {
      this.flushCurrentDatabase();
    }

    // 2. Switch currentDb pointer
    this.currentDb = cleanName;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('kanban_active_db', cleanName);
      }
    } catch (e) {}

    // 3. Load instantly from local storage for seamless transition
    this.loadFromLocalStorage(cleanName);
    this.notify();

    // 4. Pull database data from server if online
    if (this.serverAvailable !== false) {
      await this.fetchFromServer();
      this.notify();
    } else {
      this.showOfflineStatus();
      this.requestSync();
    }
  }

  async createDatabase(dbName, copyFrom = 'none') {
    if (!dbName) return false;
    const cleanName = dbName.toLowerCase().replace(/[^a-z0-9_\-]/g, '');
    if (!cleanName || cleanName === 'default' || cleanName === 'board') return false;

    // 1. Save the current database before switching
    this.flushCurrentDatabase();

    let initialColumns = (this.columns && this.columns.length > 0) ? JSON.parse(JSON.stringify(this.columns)) : JSON.parse(JSON.stringify(DEFAULT_COLUMNS));
    let initialTasks = [];
    let initialTags = {};
    let initialFavoriteTags = {};
    let initialTrash = [];

    if (copyFrom && copyFrom !== 'none') {
      const cleanCopy = (copyFrom || '').toLowerCase().replace(/[^a-z0-9_\-]/g, '') || 'default';
      const sourceKey = this.getStorageKey(cleanCopy);
      let sourceSaved = (typeof localStorage !== 'undefined') ? localStorage.getItem(sourceKey) : null;
      if (!sourceSaved && (cleanCopy === 'default' || cleanCopy === 'board') && typeof localStorage !== 'undefined') {
        sourceSaved = localStorage.getItem(STORAGE_KEY);
      }
      if (sourceSaved) {
        try {
          const parsed = JSON.parse(sourceSaved);
          initialColumns = parsed.columns || initialColumns;
          initialTasks = Array.isArray(parsed.tasks) ? parsed.tasks.map(t => this.normalizeTask(t)) : [];
          initialTags = parsed.tags || {};
          initialFavoriteTags = parsed.favoriteTags || {};
          initialTrash = [];
        } catch (e) {}
      } else if (cleanCopy === this.currentDb) {
        initialColumns = JSON.parse(JSON.stringify(this.columns));
        initialTasks = this.tasks.map(t => this.normalizeTask(t));
        initialTags = { ...this.tags };
        initialFavoriteTags = { ...this.favoriteTags };
        initialTrash = [];
      }
    }

    const createdAt = new Date().toISOString();

    // The new database replaces anything stored under the same name
    this.forgetDatabase(cleanName);
    this.markDirty(cleanName);
    this.storeBoard(cleanName, { columns: initialColumns, tasks: initialTasks, tags: initialTags, favoriteTags: initialFavoriteTags, trash: initialTrash }, createdAt);

    if (this.serverAvailable !== false && typeof fetch !== 'undefined') {
      try {
        const endpoint = this.getApiEndpoint('/api/databases', false);
        const res = await this.apiFetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: cleanName, copyFrom: copyFrom || 'none' })
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.databases)) {
            this.databases = this.withUnsyncedDatabases(data.databases);
          }
        }
      } catch (e) {
        console.warn('Could not register database with server, continuing locally', e);
      }
    }

    if (!this.databases.includes(cleanName)) {
      this.databases.push(cleanName);
    }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('kanban_database_list', JSON.stringify(this.databases));
      } catch (e) {}
    }

    // Set active state immediately in memory and notify
    this.currentDb = cleanName;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('kanban_active_db', cleanName);
      }
    } catch (e) {}

    this.columns = initialColumns;
    this.tasks = initialTasks;
    this.tags = initialTags;
    this.favoriteTags = initialFavoriteTags;
    this.trash = initialTrash;
    this.lastUpdatedAt = createdAt;
    this.notify();

    // Push state to server to ensure empty seed is committed
    if (this.serverAvailable !== false) await this.syncDatabase(cleanName);
    this.notify();

    return true;
  }

  /** Keep databases the server does not know yet because they were created offline. */
  withUnsyncedDatabases(serverDatabases) {
    const unsynced = this.databases.filter(db => !serverDatabases.includes(db) && this.getSyncRecord(db).dirty);
    return [...serverDatabases, ...unsynced];
  }

  /** Drop this device's copy of a database, including edits not yet sent. */
  forgetDatabase(dbName) {
    const cleanDb = this.cleanDbName(dbName);
    delete this.syncRecords[cleanDb];
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(this.getStorageKey(cleanDb));
      localStorage.removeItem(this.getSyncRecordKey(cleanDb));
    } catch (e) {}
  }

  async listDatabases() {
    try {
      const endpoint = this.getApiEndpoint('/api/databases', false);
      const res = await this.apiFetch(endpoint, { cache: 'no-cache' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.databases)) {
          this.databases = this.withUnsyncedDatabases(data.databases);
          if (typeof localStorage !== 'undefined') {
            try {
              localStorage.setItem('kanban_database_list', JSON.stringify(this.databases));
            } catch (e) {}
          }
          return this.databases;
        }
      }
    } catch (e) {
      // offline or unsupported
    }
    return this.databases;
  }

  async deleteDatabase(dbName) {
    const cleanName = (dbName || '').toLowerCase().replace(/[^a-z0-9_\-]/g, '');
    if (!cleanName || cleanName === 'default' || cleanName === 'board') return false;

    // 1. Cancel any pending saves immediately
    if (this.saveTimeout !== null) {
      clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
    }

    // 2. Remove from local databases array and local storage immediately
    this.databases = this.databases.filter(d => d !== cleanName);
    this.forgetDatabase(cleanName);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('kanban_database_list', JSON.stringify(this.databases));
      } catch (e) {}
    }

    // 3. Send DELETE request to server
    try {
      const endpoint = `${this.getApiEndpoint('/api/databases', false)}?name=${encodeURIComponent(cleanName)}`;
      const res = await this.apiFetch(endpoint, { method: 'DELETE' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.databases)) {
          this.databases = this.withUnsyncedDatabases(data.databases).filter(d => d !== cleanName);
          if (typeof localStorage !== 'undefined') {
            try {
              localStorage.setItem('kanban_database_list', JSON.stringify(this.databases));
            } catch (e) {}
          }
        }
      }
    } catch (e) {
      console.warn('Server error deleting database', e);
    }

    // 4. If currentDb was the deleted database, switch to default with skipPush = true!
    if (this.currentDb === cleanName) {
      await this.switchDatabase('default', true, true);
    }

    this.notify();
    return true;
  }

  async copyOrMoveTasksToDatabase(taskIds, targetDb, action = 'move') {
    if (!taskIds || taskIds.length === 0) {
      return { success: false, error: 'No tasks selected' };
    }
    const cleanTarget = (targetDb || '').toLowerCase().replace(/[^a-z0-9_\-]/g, '');
    const currentClean = (this.currentDb || 'default').toLowerCase().replace(/[^a-z0-9_\-]/g, '');
    if (!cleanTarget || cleanTarget === currentClean) {
      return { success: false, error: 'Destination database must be different from active database' };
    }

    const taskIdSet = new Set(taskIds);
    const tasksToTransfer = this.tasks.filter(t => taskIdSet.has(t.id));
    if (tasksToTransfer.length === 0) {
      return { success: false, error: 'Selected tasks not found in active database' };
    }

    // 1. Bring this device's copy of the target up to date, or use what it has if offline
    if (this.serverAvailable !== false) await this.syncDatabase(cleanTarget);
    this.getSyncRecord(cleanTarget);
    let targetData = this.readStoredBoard(cleanTarget);

    // If still null, create empty target structure
    if (!targetData) {
      targetData = {
        version: 1,
        database: cleanTarget,
        columns: JSON.parse(JSON.stringify(this.columns && this.columns.length > 0 ? this.columns : DEFAULT_COLUMNS)),
        tasks: [],
        tags: {},
        favoriteTags: {},
        trash: [],
        updatedAt: new Date().toISOString()
      };
    }

    if (!Array.isArray(targetData.tasks)) targetData.tasks = [];
    if (!targetData.tags || typeof targetData.tags !== 'object') targetData.tags = {};
    if (!Array.isArray(targetData.columns) || targetData.columns.length === 0) {
      targetData.columns = JSON.parse(JSON.stringify(DEFAULT_COLUMNS));
    }

    if (!targetData.columns.some(c => c.id === 'pending')) {
      targetData.columns.push({ id: 'pending', title: 'Pending', color: '#f59e0b', icon: '⏳', showInBoard: false });
    }
    if (!targetData.columns.some(c => c.id === 'archive')) {
      targetData.columns.push({ id: 'archive', title: 'Archive', color: '#475569', icon: '📦', showInBoard: false });
    }
    if (!targetData.columns.some(c => c.id === 'abandoned')) {
      targetData.columns.push({ id: 'abandoned', title: 'Abandoned', color: '#64748b', icon: '🚫', showInBoard: false });
    }

    // Destination columns check
    const targetColIds = new Set(targetData.columns.map(c => c.id));
    const fallbackColId = targetData.columns[0].id || 'backlog';

    // 2. Clone/Prepare tasks for target
    const nowIso = new Date().toISOString();
    const existingTargetIds = new Set(targetData.tasks.map(t => t.id));

    tasksToTransfer.forEach(task => {
      const cloned = JSON.parse(JSON.stringify(task));
      if (action === 'copy') {
        cloned.id = `task-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
        cloned.updatedAt = nowIso;
      } else {
        // Move: keep id unless collision
        if (existingTargetIds.has(cloned.id)) {
          cloned.id = `task-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
        }
        cloned.updatedAt = nowIso;
      }

      // Column mapping
      if (!targetColIds.has(cloned.columnId)) {
        cloned.columnId = fallbackColId;
      }

      // Preserve tag colors into destination
      if (Array.isArray(cloned.tags)) {
        cloned.tags.forEach(tag => {
          if (!targetData.tags[tag]) {
            targetData.tags[tag] = this.getTagColor(tag);
          }
        });
      }

      targetData.tasks.push(cloned);
      existingTargetIds.add(cloned.id);
    });

    targetData.updatedAt = nowIso;

    // 3. Save target database to localStorage and server
    this.markDirty(cleanTarget);
    this.storeBoard(cleanTarget, this.normalizeBoard(targetData), targetData.updatedAt);

    // Register cleanTarget in this.databases if not present
    if (!this.databases.includes(cleanTarget)) {
      this.databases.push(cleanTarget);
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem('kanban_database_list', JSON.stringify(this.databases));
        } catch (e) {}
      }
    }

    if (this.serverAvailable !== false) await this.syncDatabase(cleanTarget);

    // 4. If action is move, remove tasks from active database
    if (action === 'move') {
      this.tasks = this.tasks.filter(t => !taskIdSet.has(t.id));
      this.save(true);
    }

    this.notify();
    return {
      success: true,
      action,
      count: tasksToTransfer.length,
      targetDb: cleanTarget
    };
  }

  isRtmJson(data) {
    if (!data || typeof data !== 'object') return false;
    return (
      (data.config && Array.isArray(data.lists) && Array.isArray(data.tasks)) ||
      (Array.isArray(data.tasks) && data.tasks.some(t => t && t.series_id !== undefined && t.name !== undefined))
    );
  }

  convertRtmToKanban(rtmData) {
    if (!rtmData || !Array.isArray(rtmData.tasks)) {
      throw new Error('Invalid Remember The Milk JSON structure: missing tasks array');
    }

    // 1. Build lookup tables
    const listsById = {};
    let inboxListId = null;
    (rtmData.lists || []).forEach(l => {
      if (l && l.id) {
        listsById[String(l.id)] = l.name || 'List';
        if (String(l.name).toLowerCase() === 'inbox') {
          inboxListId = String(l.id);
        }
      }
    });

    const locationsById = {};
    (rtmData.locations || []).forEach(loc => {
      if (loc && loc.id) {
        locationsById[String(loc.id)] = loc.name || '';
      }
    });

    const notesBySeries = {};
    (rtmData.notes || []).forEach(n => {
      if (n && n.series_id) {
        const sid = String(n.series_id);
        if (!notesBySeries[sid]) notesBySeries[sid] = [];
        notesBySeries[sid].push(n);
      }
    });

    const tasksById = {};
    (rtmData.tasks || []).forEach(t => {
      if (t && t.id) {
        tasksById[String(t.id)] = t;
      }
    });

    // 2. Build Canonical Tag Name Registry to prevent duplicate lowercase copies of mixed-case tags
    // User requirement: "Remember The Milk JSON importer should not duplicate mixed case tags with lowercase copies."
    const canonicalTagByLower = new Map();
    const tagColorByLower = {};

    // A. Read RTM color definitions from rtmData.tags
    (rtmData.tags || []).forEach(t => {
      if (!t) return;
      const rawTag = (t.name || t.id || '').replace(/^#/, '').trim();
      if (!rawTag) return;
      const lower = rawTag.toLowerCase();
      canonicalTagByLower.set(lower, rawTag);
      if (t.background_color) {
        tagColorByLower[lower] = t.background_color;
      }
    });

    // Helper to register tags, preferring mixed-case versions over all-lowercase
    const registerTag = (raw) => {
      if (!raw) return;
      const clean = String(raw).replace(/^#/, '').trim();
      if (!clean) return;
      const lower = clean.toLowerCase();
      const existing = canonicalTagByLower.get(lower);
      if (!existing) {
        canonicalTagByLower.set(lower, clean);
      } else if (existing === lower && clean !== lower) {
        // Prefer mixed-case version (e.g. "3.Mind" over "3.mind")
        canonicalTagByLower.set(lower, clean);
      }
    };

    // B. Scan all tasks, custom lists, and locations to discover mixed-case tags
    (rtmData.tasks || []).forEach(t => {
      if (!t) return;
      (t.tags || []).forEach(registerTag);
      const listName = listsById[String(t.list_id)];
      if (listName && listName.toLowerCase() !== 'inbox' && listName.toLowerCase() !== 'sent') {
        registerTag(listName);
      }
      const locName = locationsById[String(t.location_id)];
      if (locName) registerTag(locName);
    });

    const getCanonicalTag = (raw) => {
      if (!raw) return '';
      const clean = String(raw).replace(/^#/, '').trim();
      if (!clean) return '';
      return canonicalTagByLower.get(clean.toLowerCase()) || clean;
    };

    // Build tagsMap with ONLY canonical names (never duplicate lowercase copies)
    const tagsMap = {};
    canonicalTagByLower.forEach((canonicalName, lower) => {
      const color = tagColorByLower[lower] || this.getTagColor(canonicalName);
      tagsMap[canonicalName] = color;
    });

    // 3. Process Tasks: Separate repeated tasks for consolidation vs non-repeated tasks
    const kanbanTasks = [];
    const trashTasks = [];

    const repeatGroups = new Map();
    const nonRepeatTasks = [];

    rtmData.tasks.forEach(t => {
      if (!t) return;
      if (t.repeat && String(t.repeat).trim().length > 0) {
        const nameKey = (t.name || 'Untitled').trim().toLowerCase();
        if (!repeatGroups.has(nameKey)) {
          repeatGroups.set(nameKey, []);
        }
        repeatGroups.get(nameKey).push(t);
      } else {
        nonRepeatTasks.push(t);
      }
    });

    // Helper to format date
    const formatDateYMD = (epochMs) => {
      if (!epochMs) return '';
      const d = new Date(Number(epochMs));
      if (isNaN(d.getTime())) return '';
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    // A. Process Consolidated Repeated Tasks
    // Requirement: Earliest creation timed instance is the basis; newer repeated tasks add their completion times.
    // Notes in newer repeated tasks have date stamps added in descending order by date.
    repeatGroups.forEach((instances, nameKey) => {
      if (!instances || instances.length === 0) return;

      // Sort instances ascending by date_created (earliest first)
      const sorted = [...instances].sort((a, b) => (Number(a.date_created) || 0) - (Number(b.date_created) || 0));
      const basis = sorted[0];
      const isBasisTrashed = Boolean(basis.date_trashed);

      // Collect all completion times from all instances
      const completionSet = new Set();
      sorted.forEach(inst => {
        if (inst.date_completed) {
          const dt = formatDateYMD(inst.date_completed);
          if (dt) completionSet.add(dt);
        }
      });
      const completionHistory = Array.from(completionSet).sort();

      // Collect all notes across all instances with timestamp
      const allNotes = [];
      const seenNoteIds = new Set();
      sorted.forEach(inst => {
        const seriesNotes = notesBySeries[String(inst.series_id)] || [];
        seriesNotes.forEach(n => {
          if (n && n.id && !seenNoteIds.has(String(n.id))) {
            seenNoteIds.add(String(n.id));
            const noteTime = Number(n.date_created || n.date_modified || inst.date_created || 0);
            const dateStr = formatDateYMD(noteTime) || 'Undated';
            allNotes.push({
              time: noteTime,
              dateStr,
              title: n.title ? n.title.trim() : '',
              content: n.content ? n.content.trim() : ''
            });
          }
        });
      });

      // Sort notes in descending order by date (newest first)
      allNotes.sort((a, b) => b.time - a.time);

      // Build merged description with date stamps
      const descParts = [];
      if (basis.parent_id && tasksById[String(basis.parent_id)]) {
        const parentTask = tasksById[String(basis.parent_id)];
        descParts.push(`> **Subtask of:** ${parentTask.name || 'Parent Task'}`);
      }
      allNotes.forEach(n => {
        const header = n.title ? `### [${n.dateStr}] ${n.title}` : `**[${n.dateStr}]**`;
        descParts.push(`${header}\n${n.content}`);
      });
      const description = descParts.join('\n\n---\n\n');

      // Check if any instance is currently active (not completed)
      const activeInst = sorted.find(inst => !inst.date_completed && !inst.date_trashed);
      let columnId = 'archive';
      let dueDate = '';
      let priority = 'low';

      if (activeInst) {
        const activeListName = listsById[String(activeInst.list_id)] || '';
        const isArchiveList = activeListName.toLowerCase().includes('archive');
        const isAbandonedList = activeListName.toLowerCase().includes('abandon');
        if (isAbandonedList) {
          columnId = 'abandoned';
        } else if (isArchiveList) {
          columnId = 'archive';
        } else {
          // Bugfix: Remember The Milk JSON importer should default incomplete tasks as state Pending
          columnId = 'pending';
        }

        dueDate = formatDateYMD(activeInst.date_due) || formatDateYMD(basis.date_due);
        const prioVal = activeInst.priority || basis.priority;
        if (prioVal === 'P1') priority = 'urgent';
        else if (prioVal === 'P2') priority = 'high';
        else if (prioVal === 'P3') priority = 'medium';
      } else {
        columnId = 'archive';
        dueDate = formatDateYMD(basis.date_due);
        if (basis.priority === 'P1') priority = 'urgent';
        else if (basis.priority === 'P2') priority = 'high';
        else if (basis.priority === 'P3') priority = 'medium';
      }

      // Collect tags from all instances so custom lists and locations are preserved
      const taskTagSet = new Set();
      sorted.forEach(inst => {
        (inst.tags || []).forEach(t => {
          const canonical = getCanonicalTag(t);
          if (canonical) taskTagSet.add(canonical);
        });
        const instListName = listsById[String(inst.list_id)] || '';
        if (instListName && instListName.toLowerCase() !== 'inbox' && instListName.toLowerCase() !== 'sent') {
          const canonical = getCanonicalTag(instListName);
          if (canonical) taskTagSet.add(canonical);
        }
        const locName = locationsById[String(inst.location_id)];
        if (locName) {
          const canonical = getCanonicalTag(locName);
          if (canonical) taskTagSet.add(canonical);
        }
      });
      const taskTags = Array.from(taskTagSet);

      // Determine recurrence pattern
      let repeat = { type: 'weekly' };
      const repStr = (activeInst && activeInst.repeat) || basis.repeat || '';
      if (repStr.includes('FREQ=WEEKLY')) repeat = { type: 'weekly' };
      else if (repStr.includes('FREQ=MONTHLY')) repeat = { type: 'monthly' };
      else if (repStr.includes('FREQ=YEARLY')) repeat = { type: 'annually' };
      else if (repStr.includes('FREQ=DAILY')) repeat = { type: 'weekly' };

      const now = new Date().toISOString();
      const createdAt = basis.date_created ? new Date(Number(basis.date_created)).toISOString() : now;
      const latestModified = sorted.reduce((max, inst) => Math.max(max, Number(inst.date_modified || 0)), Number(basis.date_modified || basis.date_created || 0));
      const updatedAt = latestModified ? new Date(latestModified).toISOString() : createdAt;
      const deletedAt = isBasisTrashed ? (basis.date_trashed ? new Date(Number(basis.date_trashed)).toISOString() : now) : null;

      const kTask = this.normalizeTask({
        id: `rtm_${basis.id}`,
        title: (basis.name || 'Untitled Task').trim(),
        description,
        isMarkdown: true,
        columnId,
        priority,
        dueDate,
        assignee: '',
        tags: taskTags,
        url: (basis.url || (activeInst && activeInst.url) || '').trim(),
        createdAt,
        updatedAt,
        deletedAt,
        repeat,
        completionHistory
      });

      if (basis.parent_id) {
        kTask.parentId = `rtm_${basis.parent_id}`;
      }

      if (isBasisTrashed) {
        trashTasks.push(kTask);
      } else {
        kanbanTasks.push(kTask);
      }
    });

    // B. Process Non-Repeated Tasks
    nonRepeatTasks.forEach(t => {
      if (!t) return;
      const isTrashed = Boolean(t.date_trashed);

      // Priority mapping
      let priority = 'low';
      if (t.priority === 'P1') priority = 'urgent';
      else if (t.priority === 'P2') priority = 'high';
      else if (t.priority === 'P3') priority = 'medium';

      // Status / Column mapping: completed tasks go to archive, incomplete tasks default to Pending
      const isCompleted = Boolean(t.date_completed);
      const listName = listsById[String(t.list_id)] || '';
      const isArchiveList = listName.toLowerCase().includes('archive');
      const isAbandonedList = listName.toLowerCase().includes('abandon');
      const isInboxList = String(t.list_id) === inboxListId || listName.toLowerCase() === 'inbox';

      let columnId = 'pending';
      if (isAbandonedList) {
        columnId = 'abandoned';
      } else if (isCompleted || isArchiveList) {
        columnId = 'archive';
      } else {
        // Bugfix: Remember The Milk JSON importer should default incomplete tasks as state Pending
        columnId = 'pending';
      }

      // Tags: user requirement: "custom lists should be preserved as tags", deduplicated with canonical casing
      const taskTagSet = new Set();
      (t.tags || []).forEach(tag => {
        const canonical = getCanonicalTag(tag);
        if (canonical) taskTagSet.add(canonical);
      });
      if (listName && !isInboxList && listName.toLowerCase() !== 'sent') {
        const canonical = getCanonicalTag(listName);
        if (canonical) taskTagSet.add(canonical);
      }
      const locName = locationsById[String(t.location_id)];
      if (locName) {
        const canonical = getCanonicalTag(locName);
        if (canonical) taskTagSet.add(canonical);
      }
      const taskTags = Array.from(taskTagSet);

      // Notes / Markdown Description & Parent Subtask reference
      const descParts = [];
      if (t.parent_id && tasksById[String(t.parent_id)]) {
        const parentTask = tasksById[String(t.parent_id)];
        descParts.push(`> **Subtask of:** ${parentTask.name || 'Parent Task'}`);
      }

      const seriesNotes = notesBySeries[String(t.series_id)] || [];
      seriesNotes.forEach(n => {
        if (n.title && n.title.trim()) {
          descParts.push(`### ${n.title.trim()}\n${n.content || ''}`);
        } else if (n.content && n.content.trim()) {
          descParts.push(n.content.trim());
        }
      });
      const description = descParts.join('\n\n---\n\n');

      // Due Date
      const dueDate = formatDateYMD(t.date_due);

      // Completion History
      const completionHistory = [];
      if (isCompleted && t.date_completed) {
        const dt = formatDateYMD(t.date_completed);
        if (dt) completionHistory.push(dt);
      }

      const repeat = { type: 'none' };

      // Timestamps
      const now = new Date().toISOString();
      const createdAt = t.date_created ? new Date(Number(t.date_created)).toISOString() : now;
      const updatedAt = t.date_modified ? new Date(Number(t.date_modified)).toISOString() : createdAt;
      const deletedAt = isTrashed ? (t.date_trashed ? new Date(Number(t.date_trashed)).toISOString() : now) : null;

      const kTask = this.normalizeTask({
        id: `rtm_${t.id}`,
        title: (t.name || 'Untitled Task').trim(),
        description,
        isMarkdown: true,
        columnId,
        priority,
        dueDate,
        assignee: '',
        tags: taskTags,
        url: (t.url || '').trim(),
        createdAt,
        updatedAt,
        deletedAt,
        repeat,
        completionHistory
      });

      if (t.parent_id) {
        kTask.parentId = `rtm_${t.parent_id}`;
      }

      if (isTrashed) {
        trashTasks.push(kTask);
      } else {
        kanbanTasks.push(kTask);
      }
    });

    return {
      columns: this.columns && this.columns.length > 0 ? this.columns : [...DEFAULT_COLUMNS],
      tasks: kanbanTasks,
      tags: tagsMap,
      trash: trashTasks
    };
  }

  importRtmJson(dataOrString, targetDbName = null) {
    try {
      // 1. Save the current database before switching or importing
      this.flushCurrentDatabase();

      const cleanDb = (targetDbName || this.currentDb || 'default').toLowerCase().replace(/[^a-z0-9_\-]/g, '') || 'default';
      this.currentDb = cleanDb;
      this.getSyncRecord(cleanDb); // Capture the synced state before replacing the board
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem('kanban_active_db', cleanDb);
      } catch (e) {}

      if (!this.databases.includes(cleanDb)) {
        this.databases.push(cleanDb);
      }
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem('kanban_database_list', JSON.stringify(this.databases));
        } catch (e) {}
      }

      const data = typeof dataOrString === 'string' ? JSON.parse(dataOrString) : dataOrString;
      const converted = this.convertRtmToKanban(data);
      if (converted && Array.isArray(converted.tasks)) {
        if (Array.isArray(converted.columns) && converted.columns.length > 0) {
          this.columns = converted.columns;
        } else {
          this.columns = JSON.parse(JSON.stringify(DEFAULT_COLUMNS));
        }
        this.tasks = converted.tasks.map(t => this.normalizeTask(t));
        // Isolate tags strictly to the imported database! Do NOT merge with old tags
        this.tags = (converted.tags && typeof converted.tags === 'object') ? { ...converted.tags } : {};
        this.favoriteTags = {};
        this.trash = Array.isArray(converted.trash) ? converted.trash.map(t => this.normalizeTask(t)) : [];
        this.lastUpdatedAt = new Date().toISOString();

        this.markDirty(cleanDb);
        this.saveToLocalStorage();
        this.notify();

        const savePromise = this.serverAvailable !== false ? this.syncDatabase(cleanDb) : null;
        this.lastImportPromise = savePromise;

        return { success: true, count: this.tasks.length, trashCount: this.trash.length, database: this.currentDb, savePromise };
      }
      return { success: false, error: 'Failed to convert Remember The Milk data' };
    } catch (e) {
      if (typeof console !== 'undefined' && console.error) console.error('RTM Import error', e);
      return { success: false, error: e.message };
    }
  }

  importJson(jsonString, targetDbName = null) {
    try {
      // 1. Save the current database before switching or importing
      this.flushCurrentDatabase();

      const cleanDb = (targetDbName || this.currentDb || 'default').toLowerCase().replace(/[^a-z0-9_\-]/g, '') || 'default';
      this.currentDb = cleanDb;
      this.getSyncRecord(cleanDb); // Capture the synced state before replacing the board
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem('kanban_active_db', cleanDb);
      } catch (e) {}

      if (!this.databases.includes(cleanDb)) {
        this.databases.push(cleanDb);
      }
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem('kanban_database_list', JSON.stringify(this.databases));
        } catch (e) {}
      }

      const data = JSON.parse(jsonString);
      if (this.isRtmJson(data)) {
        const res = this.importRtmJson(data, cleanDb);
        return res && res.success;
      }
      if (Array.isArray(data.tasks)) {
        if (Array.isArray(data.columns) && data.columns.length > 0) {
          this.columns = data.columns;
        } else {
          this.columns = JSON.parse(JSON.stringify(DEFAULT_COLUMNS));
        }
        this.tasks = data.tasks.map(t => this.normalizeTask(t));
        this.tags = (data.tags && typeof data.tags === 'object') ? { ...data.tags } : {};
        this.favoriteTags = (data.favoriteTags && typeof data.favoriteTags === 'object') ? { ...data.favoriteTags } : {};
        this.trash = Array.isArray(data.trash) ? data.trash.map(t => this.normalizeTask(t)) : [];
        this.lastUpdatedAt = data.updatedAt || new Date().toISOString();

        this.markDirty(cleanDb);
        this.saveToLocalStorage();
        this.notify();

        const savePromise = this.serverAvailable !== false ? this.syncDatabase(cleanDb) : null;
        this.lastImportPromise = savePromise;
        return true;
      }
      return false;
    } catch (e) {
      if (typeof console !== 'undefined' && console.error) console.error('Import error', e);
      return false;
    }
  }
}

// Markdown Rendering Utility
function renderMarkdown(md) {
  if (!md) return '';
  var html = String(md)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  // Code blocks: ```code```
  html = html.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');

  // Inline code: `code`
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Headings: #, ##, ###
  html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');

  // Bold & Italics
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(/_([^_]+)_/g, '<em>$1</em>');

  // Strikethrough
  html = html.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  // Links: [text](url)
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

  // Lists: group consecutive <li> items into <ul>
  html = html.replace(/^\s*[-*]\s+(.*)$/gim, '<li>$1</li>');
  html = html.replace(/(<li>[\s\S]*?<\/li>(?:\s*<li>[\s\S]*?<\/li>)*)/g, '<ul>$1</ul>');

  // Newlines handling outside <pre>
  var parts = html.split(/(<pre[\s\S]*?<\/pre>)/g);
  for (var i = 0; i < parts.length; i++) {
    if (!parts[i].startsWith('<pre')) {
      parts[i] = parts[i].replace(/\n\n/g, '<br><br>').replace(/\n/g, '<br>');
    }
  }
  return parts.join('');
}

/** Offer a text file to the user: a download in browsers, the share sheet in the Android app. */
function saveTextFile(name, text, mimeType) {
  if (window.KanbanPlatform) {
    window.KanbanPlatform.shareFile(name, text);
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

KanbanStore.renderMarkdown = renderMarkdown;
if (typeof window !== 'undefined') {
  window.renderMarkdown = renderMarkdown;
}

// Export singleton
window.kanbanStore = new KanbanStore();
