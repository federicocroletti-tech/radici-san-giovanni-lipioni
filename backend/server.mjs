import { join } from 'node:path';
import { createServer } from 'node:http';
import { createOidcAuthentication } from './auth.mjs';
import { createEditorialApp } from './app.mjs';
import { FileAssetStorage } from './asset-storage.mjs';
import { createPool } from './db.mjs';
import { PostgresEditorialRepository } from './repository.mjs';

const pool = createPool();
const repository = new PostgresEditorialRepository(pool);
const assetStorage = new FileAssetStorage(
  process.env['ASSET_STORAGE_DIR'] ?? join(import.meta.dirname, 'storage'),
);
const authenticate = createOidcAuthentication({
  issuer: process.env['OIDC_ISSUER'],
  audience: process.env['OIDC_AUDIENCE'],
  jwksUrl: process.env['OIDC_JWKS_URL'],
  findActiveUser: (subject) => repository.findActiveUser(subject),
});
const app = createEditorialApp({ repository, authenticate, assetStorage });
const port = Number(process.env['API_PORT'] ?? 4300);
const server = createServer(app);

server.listen(port, () => {
  console.log(`Editorial API listening on port ${port}.`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async (error) => {
      if (error) {
        console.error('Editorial API shutdown failed.', error);
        process.exitCode = 1;
      }
      await pool.end();
    });
  });
}
