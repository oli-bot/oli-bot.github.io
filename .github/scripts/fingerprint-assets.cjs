// Version the final build bytes (including minified CSS), not the display version.
const { createHash } = require('node:crypto');
const { readdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(process.argv[2] || '_site');
const versions = new Map();
const versionedAsset = /((?:href|src)="\/(?:[^"/?]+\/)*?)(assets\/(?:css|js)\/[\w.-]+|lib\/[\w.-]+)\?v=[\w.-]+(?=")/g;

function version(asset) {
  if (!versions.has(asset)) {
    const bytes = readFileSync(path.join(root, asset));
    versions.set(asset, createHash('sha256').update(bytes).digest('hex').slice(0, 16));
  }
  return versions.get(asset);
}

function fingerprint(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) fingerprint(file);
    else if (entry.isFile() && entry.name.endsWith('.html')) {
      const before = readFileSync(file, 'utf8');
      const after = before.replace(versionedAsset, (_, prefix, asset) =>
        prefix + asset + '?v=' + version(asset));
      if (after !== before) writeFileSync(file, after);
    }
  }
}

fingerprint(root);
