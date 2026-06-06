import { build } from 'esbuild';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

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

// Step 1: Bundle server (no open, for Electron)
console.log('[1/3] Bundling server...');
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

// Step 2: Build web frontend
console.log('[2/3] Building web frontend...');
execSync('npx vite build', { cwd: join(root, 'web'), stdio: 'inherit' });

// Step 3: Package with electron-builder
console.log('[3/3] Packaging Electron app...');
execSync('npx electron-builder --win --dir', { cwd: root, stdio: 'inherit' });

console.log('\ndone! Desktop app at: dist-electron/win-unpacked/ChatFork.exe');
