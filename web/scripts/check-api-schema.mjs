// Fails when src/api/schema.d.ts is stale: regenerates the types from
// ../docs/api/openapi.json into a temporary file (formatted like the committed
// one) and compares. The web twin of the backend's `npm run openapi:check`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const committed = 'src/api/schema.d.ts';
const dir = mkdtempSync(join(tmpdir(), 'qaryati-web-schema-'));
const fresh = join(dir, 'schema.d.ts');

try {
  const bin = (name) => join('node_modules', '.bin', name);
  execFileSync(bin('openapi-typescript'), ['../docs/api/openapi.json', '--output', fresh], {
    stdio: 'ignore',
  });
  // --stdin-filepath applies the committed file's Prettier config to the fresh copy.
  const formatted = execFileSync(bin('prettier'), ['--stdin-filepath', committed], {
    input: readFileSync(fresh),
  }).toString();

  if (formatted !== readFileSync(committed, 'utf8')) {
    console.error(
      `${committed} is stale: docs/api/openapi.json changed. Run \`npm run api:generate\` and commit the result.`,
    );
    process.exit(1);
  }
  console.log(`${committed} matches docs/api/openapi.json`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
