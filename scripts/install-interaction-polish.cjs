'use strict';
// Install hs-interaction-polish into the built site/ (production build step and local preview).
// Content-hashed tags are appended before </body>; earlier prototype tags are replaced.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), cp = require('node:child_process');
const assert = require('node:assert/strict');
process.chdir(path.resolve(__dirname, '..'));
assert(fs.existsSync('site/index.html'), 'Build the local site first');
const files = ['hs-interaction-polish.js', 'hs-interaction-polish.css'];
cp.execFileSync(process.execPath, ['--check', files[0]]);
const tags = files.map(name => {
  const data = fs.readFileSync(name);
  fs.writeFileSync('site/' + name, data);
  const v = crypto.createHash('sha256').update(data).digest('hex').slice(0, 12);
  return name.endsWith('.css') ? `<link rel="stylesheet" href="/${name}?v=${v}">` : `<script defer src="/${name}?v=${v}"></script>`;
});
let html = fs.readFileSync('site/index.html', 'utf8');
html = html.replace(/<link rel="stylesheet" href="\/hs-(?:local|interaction)-polish\.css[^"]*">\n?/g, '')
           .replace(/<script defer src="\/hs-(?:local|interaction)-polish\.js[^"]*"><\/script>\n?/g, '');
assert(html.includes('</body>'), 'index.html has no </body>');
html = html.replace('</body>', tags.join('\n') + '\n</body>');
fs.writeFileSync('site/index.html.tmp', html); fs.renameSync('site/index.html.tmp', 'site/index.html');
console.log('Installed', tags.join(' '));
