// Generates the @solana/kit client for the turn program from the Anchor IDL.
// Output: program/clients/generated (used by tests and scripts) and app/src/generated (used by the app).
import { readFileSync, rmSync, cpSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createFromRoot } from 'codama';
import { rootNodeFromAnchor, type AnchorIdl } from '@codama/nodes-from-anchor';
import { renderVisitor } from '@codama/renderers-js';

const here = dirname(fileURLToPath(import.meta.url));
const idl = JSON.parse(readFileSync(join(here, 'target/idl/turn.json'), 'utf8')) as AnchorIdl;
const codama = createFromRoot(rootNodeFromAnchor(idl));

const out = join(here, 'clients/generated');
rmSync(out, { recursive: true, force: true });
await codama.accept(renderVisitor(out, { formatCode: false, deleteFolderBeforeRendering: true, syncPackageJson: false }));

const appOut = join(here, '../app/src/generated');
rmSync(appOut, { recursive: true, force: true });
cpSync(out, appOut, { recursive: true });

// Deno copy for Supabase Edge Functions: explicit .ts paths and npm: specifiers.
const denoOut = join(here, '../supabase/functions/_shared/generated');
rmSync(denoOut, { recursive: true, force: true });
cpSync(out, denoOut, { recursive: true });
const NPM: Record<string, string> = { '@solana/kit': 'npm:@solana/kit@^8.6.0' };
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.ts')) {
      const src = readFileSync(p, 'utf8').replace(/from '([^']+)'/g, (_m, spec: string) => {
        if (NPM[spec]) return `from '${NPM[spec]}'`;
        if (!spec.startsWith('.')) return `from 'npm:${spec}'`;
        const abs = join(dirname(p), spec);
        if (existsSync(abs) && statSync(abs).isDirectory()) return `from '${spec}/index.ts'`;
        return `from '${spec}.ts'`;
      });
      writeFileSync(p, src);
    }
  }
};
walk(denoOut);
console.log('Codama client written to', out, appOut, 'and', denoOut);
