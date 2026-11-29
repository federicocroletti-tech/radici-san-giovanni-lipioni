import { createOidcAuthentication } from '../backend/auth.mjs';
import { createEditorialApp } from '../backend/app.mjs';
import { createPool } from '../backend/db.mjs';
import { PostgresEditorialRepository } from '../backend/repository.mjs';
import { VercelBlobAssetStorage } from '../backend/vercel-blob-storage.mjs';

const pool = createPool({
  ...process.env,
  PGPOOL_MAX: process.env['PGPOOL_MAX'] ?? '3',
});
const repository = new PostgresEditorialRepository(pool);
const assetStorage = new VercelBlobAssetStorage();
const authenticate = createOidcAuthentication({
  issuer: process.env['OIDC_ISSUER'],
  audience: process.env['OIDC_AUDIENCE'],
  jwksUrl: process.env['OIDC_JWKS_URL'],
  findActiveUser: (subject) => repository.findActiveUser(subject),
});

export default createEditorialApp({ repository, authenticate, assetStorage });
