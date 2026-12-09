import { cpSync, mkdirSync, rmSync } from 'node:fs';

const publishDirectory = new URL('../dist/', import.meta.url);

rmSync(publishDirectory, { recursive: true, force: true });
mkdirSync(publishDirectory, { recursive: true });

for (const entry of ['index.html', 'css', 'js', 'assets']) {
  cpSync(new URL(`../${entry}`, import.meta.url), new URL(entry, publishDirectory), {
    recursive: true,
  });
}
