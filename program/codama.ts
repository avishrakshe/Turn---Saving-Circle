// Generates the @solana/kit client for the turn program from the Anchor IDL.
// Output: program/clients/generated (used by tests and scripts) and app/src/generated (used by the app).
import { readFileSync, rmSync, cpSync } from 'node:fs';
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
console.log('Codama client written to', out, 'and', appOut);
