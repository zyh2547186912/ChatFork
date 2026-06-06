import { build } from 'esbuild';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { cpSync, copyFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

// --- Step 1: esbuild bundle ---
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

console.log('[1/4] Bundling server...');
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

// --- Step 2: Build web ---
console.log('[2/4] Building web frontend...');
execSync('npx vite build', { cwd: join(root, 'web'), stdio: 'inherit' });

// --- Step 3: Generate SEA blob ---
console.log('[3/4] Generating SEA blob...');
execSync('node --experimental-sea-config sea-config.json', { cwd: root, stdio: 'inherit' });

// --- Step 4: Create executable ---
console.log('[4/4] Creating executable...');
const releaseDir = join(root, 'release');
mkdirSync(releaseDir, { recursive: true });

const nodeExe = process.execPath;
const outExe = join(releaseDir, 'chatfork.exe');

copyFileSync(nodeExe, outExe);

// Inject the SEA blob using postject
execSync(
  `npx postject "${outExe}" NODE_SEA_BLOB dist/sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`,
  { cwd: root, stdio: 'inherit' }
);

// Copy web assets next to exe
const webTarget = join(releaseDir, 'web');
if (existsSync(webTarget)) rmSync(webTarget, { recursive: true });
cpSync(join(root, 'web', 'dist'), webTarget, { recursive: true });

console.log('\ndone! Distribution ready at: release/');
console.log('  release/chatfork.exe');
console.log('  release/web/  (static assets)');
