// Independent entry keeps the driving game out of the mayor bundle.
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
const path = rel=>fileURLToPath(new URL(rel,import.meta.url));
await build({
  root:path('../../last-human-shift/'), configFile:false, base:'./', publicDir:false,
  build:{ target:'es2022', outDir:path('../../dist/last-human-shift/'),
    emptyOutDir:true, assetsInlineLimit:120000, reportCompressedSize:false },
});
