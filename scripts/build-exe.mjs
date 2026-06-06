import { build } from 'esbuild';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { cpSync, copyFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

// Plugin: replace import.meta.url with CJS equivalent
const importMetaPlugin = {
  name: 'import-meta-url',
  setup(b) {
    b.onLoad({ filter: /\.ts$/ }, async (args) => {
      const { readFileSync } = await import('node:fs');
      let contents = readFileSync(args.path, 'utf-8');
      contents = contents.replace(
        /dirname\(fileURLToPath\(import\.meta\.url\)\)/g,
        '__dirname'
      );
      contents = contents.replace(
        /import\.meta\.url/g,
        '("file:///" + __filename.replace(/\\\\/g, "/"))'
      );
      return { contents, loader: 'ts' };
    });
  },
};

// --- Step 1: Bundle server (with open, for standalone SEA exe) ---
console.log('[1/5] Bundling server (standalone)...');
await build({
  entryPoints: [join(root, 'bin', 'chatfork.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: join(root, 'dist', 'chatfork.cjs'),
  minify: false,
  plugins: [importMetaPlugin],
});

// --- Step 2: Bundle server-only (no open, for Electron) ---
console.log('[2/5] Bundling server (electron, no open)...');
await build({
  entryPoints: [join(root, 'server', 'index.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: join(root, 'dist', 'server.cjs'),
  minify: false,
  plugins: [importMetaPlugin],
});

// --- Step 3: Build web ---
console.log('[3/5] Building web frontend...');
execSync('npx vite build', { cwd: join(root, 'web'), stdio: 'inherit' });

// --- Step 4: Generate SEA blob + standalone exe ---
console.log('[4/5] Generating SEA executable...');
execSync('node --experimental-sea-config sea-config.json', { cwd: root, stdio: 'inherit' });

const releaseDir = join(root, 'release');
mkdirSync(releaseDir, { recursive: true });

const nodeExe = process.execPath;
const outExe = join(releaseDir, 'chatfork.exe');
copyFileSync(nodeExe, outExe);

execSync(
  `npx postject "${outExe}" NODE_SEA_BLOB dist/sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`,
  { cwd: root, stdio: 'inherit' }
);

// Copy web assets next to standalone exe
const webTarget = join(releaseDir, 'web');
if (existsSync(webTarget)) rmSync(webTarget, { recursive: true });
cpSync(join(root, 'web', 'dist'), webTarget, { recursive: true });

// --- Step 5: Package Electron app ---
console.log('[5/5] Packaging Electron app...');
execSync('npx electron-builder --win --dir', { cwd: root, stdio: 'inherit' });

console.log('\ndone!');
console.log('  release/chatfork.exe + release/web/  (standalone, opens browser)');
console.log('  dist-electron/  (desktop app with native window)');
