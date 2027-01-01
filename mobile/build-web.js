/**
 * Copy the web app from the parent folder into www/ and add the parts only the
 * Android app needs. Run through `npm run sync`.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'www');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'mobile'), { recursive: true });
['css', 'js'].forEach(dir => fs.cpSync(path.join(ROOT, dir), path.join(OUT, dir), { recursive: true }));
fs.copyFileSync(path.join(ROOT, 'manifest.json'), path.join(OUT, 'manifest.json'));
fs.cpSync(path.join(__dirname, 'src'), path.join(OUT, 'mobile'), { recursive: true });
fs.copyFileSync(
  path.join(path.dirname(require.resolve('@capacitor/core/package.json')), 'dist', 'capacitor.js'),
  path.join(OUT, 'mobile', 'capacitor.js')
);

function insertBefore(html, marker, addition) {
  if (html.split(marker).length !== 2) throw new Error(`Expected exactly one ${marker} in index.html`);
  return html.replace(marker, () => `${addition}\n${marker}`);
}

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
html = insertBefore(html, '</head>', '  <link rel="stylesheet" href="mobile/mobile.css">');
// platform.js must run before the store in models.js is created
html = insertBefore(html, '  <script src="js/sync-merge.js"></script>',
  '  <script src="mobile/capacitor.js"></script>\n  <script src="mobile/platform.js"></script>');
html = insertBefore(html, '</body>', '  <script src="mobile/summary.js"></script>\n  <script src="mobile/reminders.js"></script>\n  <script src="mobile/settings.js"></script>\n  <script src="mobile/header.js"></script>');
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log(`Web app copied to ${path.relative(process.cwd(), OUT) || OUT}`);
