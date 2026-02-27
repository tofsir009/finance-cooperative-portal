import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const standaloneRoot = path.join(root, '.next', 'standalone');
const standaloneNext = path.join(standaloneRoot, '.next');

if (!fs.existsSync(standaloneRoot)) {
  process.exit(0);
}

fs.mkdirSync(standaloneNext, { recursive: true });

const staticSrc = path.join(root, '.next', 'static');
const staticDest = path.join(standaloneNext, 'static');
if (fs.existsSync(staticSrc)) {
  fs.cpSync(staticSrc, staticDest, { recursive: true, force: true });
}

const publicSrc = path.join(root, 'public');
const publicDest = path.join(standaloneRoot, 'public');
if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, publicDest, { recursive: true, force: true });
}
