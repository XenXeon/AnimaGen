// Bundles the CLI, the export worker and the review app with esbuild.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';

const banner = { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" };
const node = { bundle: true, platform: 'node', format: 'esm', target: 'node22', external: ['@napi-rs/canvas'], banner, loader: { '.json': 'json' }, logLevel: 'warning' };

mkdirSync('dist', { recursive: true });
await Promise.all([
  build({ ...node, entryPoints: ['src/cli/main.ts'], outfile: 'dist/cli.mjs' }),
  build({ ...node, entryPoints: ['src/render/render-worker.ts'], outfile: 'dist/render-worker.mjs' }),
  build({ bundle: true, platform: 'browser', format: 'esm', target: 'es2022', entryPoints: ['src/studio/app/main.ts'], outfile: 'dist/studio.js', loader: { '.json': 'json' }, logLevel: 'warning' }),
]);
copyFileSync('src/studio/studio.html', 'dist/studio.html');
copyFileSync('src/schema/project.schema.json', 'dist/project.schema.json');
console.log('built dist/');
