/**
 * Top bar for phones: puts the buttons that don't fit into a menu.
 */
(function () {
  const platform = window.KanbanPlatform;
  const store = window.kanbanStore;
  const byId = id => document.getElementById(id);
  const ITEMS = [
    ['btn-summary', '🔔', 'Morning summary'],
    ['btn-db-add', '🗄️', 'New database'],
    ['btn-db-del', '🗑️', 'Delete this database'],
    ['btn-export-json', '💾', 'Back up tasks'],
    ['btn-import-json', '📂', 'Restore a backup'],
    ['btn-toggle-theme', '🌗', 'Light or dark theme'],
    ['btn-reset-data', '🔄', 'Reset this database'],
    ['btn-python-logs', '📜', 'Server logs'],
    ['btn-github-link', '🌐', 'GitHub page']
  ];
  const original = name => byId(name) || document.querySelector(`.${name}`);

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'btn-app-menu';
  button.className = 'btn-icon';
  button.textContent = '⋮';
  button.setAttribute('aria-label', 'More');
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  document.querySelector('.header-actions').appendChild(button);

  const menu = document.createElement('div');
  menu.id = 'app-menu';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  const rows = ITEMS.map(([name, icon, label]) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.setAttribute('role', 'menuitem');
    const mark = document.createElement('span');
    mark.textContent = icon;
    mark.setAttribute('aria-hidden', 'true');
    row.append(mark, label);
    row.addEventListener('click', () => {
      toggle(false);
      original(name).click();
    });
    menu.appendChild(row);
    return [name, row];
  });
  byId('app').appendChild(menu);

  function toggle(show) {
    // Some buttons only apply sometimes, such as deleting a database or the server's logs
    rows.forEach(([name, row]) => {
      const source = original(name);
      row.hidden = !source || source.style.display === 'none';
    });
    menu.hidden = !show;
    button.setAttribute('aria-expanded', String(show));
  }
  button.addEventListener('click', () => toggle(menu.hidden));
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !menu.contains(event.target) && !button.contains(event.target)) toggle(false);
  }, true);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') toggle(false);
  });
  // For the back button, which closes open menus before it leaves the app
  platform.closeMenu = () => {
    const wasOpen = !menu.hidden;
    toggle(false);
    return wasOpen;
  };

  // Phones show the sync status as a colored dot, so give screen readers the words
  const pill = byId('server-sync-indicator');
  pill.setAttribute('role', 'button');
  store.onSyncChange((status, message) => pill.setAttribute('aria-label', message || status));
})();
