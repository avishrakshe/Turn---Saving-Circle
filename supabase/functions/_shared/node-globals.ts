// Some npm dependencies expect Node's global `Buffer`. Deno provides it to npm: modules, but not to code that has
// been pre-bundled (`deno bundle`), which is how the actions function is deployed. Import this module first.
import { Buffer } from 'node:buffer'

const g = globalThis as { Buffer?: typeof Buffer }
g.Buffer ??= Buffer
