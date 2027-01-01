/** Tests for the morning summary's text and dates. Run with `node test-summary.js`. */
const assert = require('assert');
const { plan } = require('./src/summary.js');

const task = (title, dueDate, extra = {}) => ({ title, dueDate, columnId: 'backlog', priority: 'medium', ...extra });
const early = new Date(2026, 11, 30, 7, 0);

// Today's tasks come first, by priority, then overdue ones. Finished and undated tasks don't count.
let [first, second] = plan([
  task('Old', '2026-12-28'),
  task('Low', '2026-12-30', { priority: 'low' }),
  task('Urgent\n thing', '2026-12-30', { priority: 'urgent' }),
  task('Finished', '2026-12-30', { columnId: 'done' }),
  task('No date', '')
], '09:00', early);
assert.strictEqual(first.title, '2 tasks due today, 1 overdue');
assert.strictEqual(first.largeBody, 'Urgent thing\nLow\nOverdue: Old');
assert.strictEqual(first.id, 20261230);
assert.strictEqual(first.at.getTime(), new Date(2026, 11, 30, 9, 0).getTime());
assert.strictEqual(second.title, '3 tasks overdue');
assert.strictEqual(second.id, 20261231);

// Today's summary is not repeated once its time has passed, and the year can change
const late = plan([task('A', '2027-01-01')], '07:00', early);
assert.strictEqual(late[0].id, 20270101);
assert.strictEqual(late[0].title, '1 task due today');

// Nothing due means no notification
assert.deepStrictEqual(plan([task('Far away', '2028-01-01')], '09:00', early), []);

// Long lists are shortened
[first] = plan(Array.from({ length: 12 }, (_, i) => task(`T${i}`, '2026-12-30')), '09:00', early);
assert.strictEqual(first.largeBody.split('\n').length, 8);
assert.ok(first.largeBody.endsWith('and 5 more'));

// The hour stays the same when the clocks change
process.env.TZ = 'America/New_York';
const hours = plan([task('A', '2026-03-01')], '09:00', new Date(2026, 2, 1, 7)).map(e => e.at.getHours());
assert.strictEqual(hours.length, 30);
assert.ok(hours.every(h => h === 9));

console.log('Morning summary tests passed');
