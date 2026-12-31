/**
 * Works out what the morning summary says on each of the coming days. Android shows the
 * notifications without starting the app, so their text has to be ready in advance.
 */
(function (root) {
  const DAYS_AHEAD = 30;
  const MAX_LINES = 8;
  const FINISHED_COLUMNS = ['done', 'archive', 'abandoned'];
  const PRIORITIES = ['urgent', 'high', 'medium', 'low'];

  const pad = number => String(number).padStart(2, '0');
  const dayText = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const priorityRank = task => (PRIORITIES.indexOf(task.priority) + PRIORITIES.length + 1) % (PRIORITIES.length + 1);
  const oneLine = text => String(text || 'Untitled task').replace(/\s+/g, ' ').trim();

  /** Text for one day, or null if nothing is due. Tasks due that day come before overdue ones. */
  function summarize(tasks, day) {
    const dueToday = tasks.filter(t => t.dueDate === day).sort((a, b) => priorityRank(a) - priorityRank(b));
    const overdue = tasks.filter(t => t.dueDate < day)
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate) || priorityRank(a) - priorityRank(b));
    const lines = [...dueToday.map(t => oneLine(t.title)), ...overdue.map(t => `Overdue: ${oneLine(t.title)}`)];
    if (lines.length === 0) return null;

    const tasksText = count => `${count} ${count === 1 ? 'task' : 'tasks'}`;
    let title = `${tasksText(overdue.length)} overdue`;
    if (dueToday.length > 0) {
      title = `${tasksText(dueToday.length)} due today`;
      if (overdue.length > 0) title += `, ${overdue.length} overdue`;
    }
    const shown = lines.length > MAX_LINES ? lines.slice(0, MAX_LINES - 1) : lines;
    if (shown.length < lines.length) shown.push(`and ${lines.length - shown.length} more`);
    return { title, body: lines[0], largeBody: shown.join('\n') };
  }

  /**
   * One entry per coming day that has something due: `{ id, at, title, body, largeBody }`.
   * The id is the date as a number, so a summary that is already showing is left alone.
   * `time` is "HH:MM" in the phone's time zone.
   */
  function plan(tasks, time, now = new Date()) {
    const open = tasks.filter(t => /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) && !FINISHED_COLUMNS.includes(t.columnId));
    const [hours, minutes] = time.split(':').map(Number);
    const entries = [];
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hours, minutes);
      if (at <= now) continue;
      const day = dayText(at);
      const text = summarize(open, day);
      if (text) entries.push({ id: Number(day.replace(/-/g, '')), at, ...text });
    }
    return entries;
  }

  root.KanbanSummary = { plan };
  if (typeof module !== 'undefined') module.exports = root.KanbanSummary;
})(typeof window !== 'undefined' ? window : globalThis);
