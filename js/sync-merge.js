/**
 * Three-way merge for board data.
 *
 * `base` is the last copy this device and the server agreed on, `local` is this
 * device's copy and `remote` is the server's. Comparing each side with `base` shows
 * who changed what, so edits from two devices are combined instead of one copy
 * overwriting the other. All functions are pure. With no `base` (this device has
 * never synced the board), everything present on either side is kept.
 */
(function (root) {
  // Bookkeeping fields: a difference here alone does not count as an edit.
  const UNTRACKED_FIELDS = new Set(['createdAt', 'updatedAt']);
  // Fields that only make sense together, resolved as one unit.
  const FIELD_GROUPS = [
    ['columnId', 'completedAt', 'abandonedAt'],
    ['inTrash', 'deletedAt']
  ];
  const SET_FIELDS = new Set(['tags', 'completionHistory']);

  /** Serialize with sorted keys, treating empty values as equal to missing ones. */
  function canonical(value) {
    if (value === undefined || value === null || value === '') return 'null';
    if (Array.isArray(value)) return value.length ? '[' + value.map(canonical).join(',') + ']' : 'null';
    if (typeof value === 'object') {
      return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
    }
    return JSON.stringify(value);
  }

  const same = (a, b) => canonical(a) === canonical(b);

  function sameItem(a, b) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      if (!UNTRACKED_FIELDS.has(key) && !same(a[key], b[key])) return false;
    }
    return true;
  }

  /** Time of the last edit. Deleting sets `deletedAt` without touching `updatedAt`. */
  function editTime(item) {
    return Math.max(Date.parse(item.updatedAt) || 0, Date.parse(item.deletedAt) || 0);
  }

  /** Keep additions from both sides and drop what either side removed. */
  function mergeSet(base, local, remote) {
    const inBase = new Set(base || []);
    const inLocal = new Set(local || []);
    const inRemote = new Set(remote || []);
    return [...new Set([...inRemote, ...inLocal])].filter(value =>
      inBase.has(value) ? inLocal.has(value) && inRemote.has(value) : true);
  }

  /**
   * Merge two edited copies of one item. The newer edit wins a field both changed.
   * `preferRemote` decides when neither is newer, as for columns, which have no times.
   */
  function mergeItem(base, local, remote, preferRemote) {
    const lead = editTime(remote) - editTime(local);
    const winner = lead > 0 || (lead === 0 && preferRemote) ? remote : local;
    const merged = {};
    const setField = (key, value) => { if (value !== undefined) merged[key] = value; };
    const grouped = new Set();

    FIELD_GROUPS.forEach(group => {
      const changed = side => !base || !same(side[group[0]], base[group[0]]);
      const localChanged = changed(local);
      const remoteChanged = changed(remote);
      let source = winner;
      if (localChanged !== remoteChanged) source = localChanged ? local : remote;
      group.forEach(key => {
        grouped.add(key);
        setField(key, source[key]);
      });
    });

    new Set([...Object.keys(remote), ...Object.keys(local)]).forEach(key => {
      if (grouped.has(key)) return;
      if (base && same(local[key], base[key])) setField(key, remote[key]);
      else if (base && same(remote[key], base[key])) setField(key, local[key]);
      else if (base && SET_FIELDS.has(key)) {
        const values = mergeSet(base[key], local[key], remote[key]);
        merged[key] = key === 'completionHistory' ? values.sort() : values;
      } else setField(key, winner[key]);
    });

    if (winner.updatedAt) merged.updatedAt = winner.updatedAt;
    const createdAt = remote.createdAt || local.createdAt;
    if (createdAt) merged.createdAt = createdAt;
    return merged;
  }

  /** Merge maps of id -> item. A deletion never discards the other side's edit. */
  function mergeItems(base, local, remote, preferRemote) {
    const merged = new Map();
    new Set([...remote.keys(), ...local.keys()]).forEach(id => {
      const b = base ? base.get(id) : undefined;
      const l = local.get(id);
      const r = remote.get(id);
      if (l && r) merged.set(id, mergeItem(b, l, r, preferRemote));
      else if (!b || !sameItem(b, l || r)) merged.set(id, l || r);
    });
    return merged;
  }

  /** Merge plain key -> value maps such as tag colors. `preferRemote` decides ties. */
  function mergeMap(base, local, remote, preferRemote) {
    const merged = {};
    new Set([...Object.keys(remote), ...Object.keys(local)]).forEach(key => {
      const localChanged = !base || !same(local[key], base[key]);
      const remoteChanged = !base || !same(remote[key], base[key]);
      let useLocal = localChanged && !(preferRemote && remoteChanged);
      if (!base && !(key in local && key in remote)) useLocal = key in local;
      const value = useLocal ? local[key] : remote[key];
      if (value !== undefined) merged[key] = value;
    });
    return merged;
  }

  /** Order merged ids: follow this device if it reordered, otherwise the server. */
  function mergeOrder(baseIds, localIds, remoteIds, keep) {
    const inLocal = new Set(localIds);
    const inBase = new Set(baseIds || []);
    const localReordered = !baseIds ||
      !same(baseIds.filter(id => inLocal.has(id)), localIds.filter(id => inBase.has(id)));
    const [primary, secondary] = localReordered ? [localIds, remoteIds] : [remoteIds, localIds];

    const order = primary.filter(id => keep.has(id));
    const placed = new Set(order);
    // Group ids that only the other side has behind the neighbor they followed there.
    const followers = new Map();
    let anchor = null;
    secondary.forEach(id => {
      if (!keep.has(id)) return;
      if (placed.has(id)) {
        anchor = id;
        return;
      }
      if (!followers.has(anchor)) followers.set(anchor, []);
      followers.get(anchor).push(id);
      placed.add(id);
    });
    const result = [...(followers.get(null) || [])];
    order.forEach(id => result.push(id, ...(followers.get(id) || [])));
    // An item can move between tasks and trash without being listed on either side here.
    keep.forEach(id => { if (!placed.has(id)) result.push(id); });
    return result;
  }

  const ids = list => list.map(item => item.id);
  const byId = list => new Map(list.map(item => [item.id, item]));

  /** Index tasks and trash together, so deleting and restoring count as edits. */
  function indexTasks(board) {
    const index = new Map();
    board.trash.forEach(task => index.set(task.id, { ...task, inTrash: true }));
    board.tasks.forEach(task => {
      if (!index.has(task.id)) index.set(task.id, { ...task, inTrash: false });
    });
    return index;
  }

  function mergeBoards(base, local, remote, preferRemote = false) {
    const tasks = mergeItems(base && indexTasks(base), indexTasks(local), indexTasks(remote), preferRemote);
    const columns = mergeItems(base && byId(base.columns), byId(local.columns), byId(remote.columns), preferRemote);

    // Never drop a column that a merged task still sits in.
    const knownColumns = byId([...(base ? base.columns : []), ...remote.columns, ...local.columns]);
    tasks.forEach(task => {
      if (!columns.has(task.columnId) && knownColumns.has(task.columnId)) {
        columns.set(task.columnId, knownColumns.get(task.columnId));
      }
    });

    const pick = (listName, inTrash) => {
      const keep = new Set([...tasks.keys()].filter(id => tasks.get(id).inTrash === inTrash));
      return mergeOrder(base && ids(base[listName]), ids(local[listName]), ids(remote[listName]), keep)
        .map(id => {
          const { inTrash: _location, ...task } = tasks.get(id);
          return task;
        });
    };

    return {
      columns: mergeOrder(base && ids(base.columns), ids(local.columns), ids(remote.columns), new Set(columns.keys()))
        .map(id => columns.get(id)),
      tasks: pick('tasks', false),
      trash: pick('trash', true),
      tags: mergeMap(base && base.tags, local.tags, remote.tags, preferRemote),
      favoriteTags: mergeMap(base && base.favoriteTags, local.favoriteTags, remote.favoriteTags, preferRemote)
    };
  }

  root.KanbanSync = { mergeBoards };
})(typeof window !== 'undefined' ? window : globalThis);
