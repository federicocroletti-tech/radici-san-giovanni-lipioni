import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createOidcAuthentication } from '../auth.mjs';
import { createEditorialApp } from '../app.mjs';

const issuer = 'https://identity.example.test/';
const audience = 'radici-editorial-api';
const publicAssetBytes = Buffer.from('normalized image bytes');
const roles = new Map([
  ['editor-subject', 'editor'],
  ['reviewer-subject', 'reviewer'],
  ['publisher-subject', 'publisher'],
  ['admin-subject', 'admin'],
]);
const records = new Map([
  [
    'place-one',
    {
      id: 'place-one',
      kind: 'place',
      editorialStatus: 'review',
      version: 1,
      name: { it: 'Luogo', en: 'Place', fr: 'Lieu' },
    },
  ],
]);
let jwksServer;
let apiServer;
let privateKey;
let publicJwk;
let baseUrl;

const repository = {
  async findActiveUser(subject) {
    const role = roles.get(subject);
    return role ? { role } : null;
  },
  async listPublic() {
    return [
      {
        id: 'place-one',
        name: { it: 'Luogo', en: 'Place', fr: 'Lieu' },
        editorialStatus: 'published',
        version: 4,
      },
    ];
  },
  async getPublicAsset(id) {
    return id === '00000000-0000-4000-8000-000000000001'
      ? { mime_type: 'image/png', storage_key: 'editorial/asset.png' }
      : null;
  },
  async listEditorial() {
    return [...records.values()];
  },
  async getRecord(id) {
    const record = records.get(id);
    if (!record) throw Object.assign(new Error('missing'), { status: 404, title: 'Not found' });
    return record;
  },
  async create(_resource, record, actor) {
    const created = {
      ...record,
      id: 'place-created',
      kind: 'place',
      editorialStatus: 'draft',
      version: 1,
      createdBy: actor,
    };
    records.set(created.id, created);
    return created;
  },
  async update(_resource, id, record, expectedVersion) {
    if (!Number.isInteger(expectedVersion)) {
      throw Object.assign(new Error('If-Match required'), { status: 428 });
    }
    if (expectedVersion !== records.get(id).version) {
      throw Object.assign(new Error('version conflict'), { status: 412 });
    }
    return { ...record, id, editorialStatus: 'review', version: expectedVersion + 1 };
  },
  async transition(_resource, id, status, _actor, _requestId, expectedVersion) {
    if (!Number.isInteger(expectedVersion)) {
      throw Object.assign(new Error('If-Match required'), { status: 428 });
    }
    if (expectedVersion !== records.get(id).version) {
      throw Object.assign(new Error('version conflict'), { status: 412 });
    }
    const updated = { ...records.get(id), editorialStatus: status, version: 2 };
    records.set(id, updated);
    return updated;
  },
  async history() {
    return [];
  },
  async listEditorialUsers() {
    return [];
  },
  async upsertEditorialUser(subject, user) {
    return { subject, ...user };
  },
};

before(async () => {
  const keys = await generateKeyPair('RS256');
  privateKey = keys.privateKey;
  publicJwk = { ...(await exportJWK(keys.publicKey)), kid: 'test-key', use: 'sig', alg: 'RS256' };

  jwksServer = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ keys: [publicJwk] }));
  });
  await new Promise((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
  const jwksAddress = jwksServer.address();
  const authenticate = createOidcAuthentication({
    issuer,
    audience,
    jwksUrl: `http://127.0.0.1:${jwksAddress.port}/.well-known/jwks.json`,
    findActiveUser: (subject) => repository.findActiveUser(subject),
  });

  apiServer = createServer(
    createEditorialApp({
      repository,
      authenticate,
      assetStorage: { read: async () => publicAssetBytes },
    }),
  );
  await new Promise((resolve) => apiServer.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${apiServer.address().port}`;
});

after(async () => {
  await Promise.all(
    [apiServer, jwksServer].map(
      (server) =>
        new Promise((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        ),
    ),
  );
});

test('public collections keep the JSON-compatible shape without editorial metadata', async () => {
  const response = await fetch(`${baseUrl}/api/v1/public/places`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), [
    {
      id: 'place-one',
      name: { it: 'Luogo', en: 'Place', fr: 'Lieu' },
    },
  ]);
});

test('public assets are streamed through the selected storage adapter', async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/public/assets/00000000-0000-4000-8000-000000000001`,
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), publicAssetBytes);
});

test('editorial routes reject anonymous and invalid bearer tokens', async () => {
  const anonymous = await fetch(`${baseUrl}/api/v1/editorial/places`);
  assert.equal(anonymous.status, 401);
  assert.match(anonymous.headers.get('www-authenticate'), /Bearer/);

  const invalid = await fetch(`${baseUrl}/api/v1/editorial/places`, {
    headers: { Authorization: 'Bearer not-a-jwt' },
  });
  assert.equal(invalid.status, 401);
});

test('editor can create a draft but cannot approve an item', async () => {
  const token = await createToken('editor-subject');
  const created = await fetch(`${baseUrl}/api/v1/editorial/places`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      category: 'historic',
      tags: [],
      isVerifiedContent: false,
    }),
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).editorialStatus, 'draft');

  const forbiddenTransition = await fetch(
    `${baseUrl}/api/v1/editorial/places/place-one/transitions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'If-Match': '"1"',
      },
      body: JSON.stringify({ to: 'approved' }),
    },
  );
  assert.equal(forbiddenTransition.status, 409);
});

test('editorial updates require an optimistic version precondition', async () => {
  const token = await createToken('editor-subject');
  const response = await fetch(`${baseUrl}/api/v1/editorial/places/place-one`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ category: 'historic' }),
  });
  assert.equal(response.status, 428);
});

test('reviewer transitions require If-Match and an explicit reason when returning to draft', async () => {
  const token = await createToken('reviewer-subject');
  const response = await fetch(`${baseUrl}/api/v1/editorial/places/place-one/transitions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'If-Match': '"1"',
    },
    body: JSON.stringify({ to: 'draft', comment: 'Please add the missing evidence.' }),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).editorialStatus, 'draft');
});

test('a token without an assigned active editorial role is forbidden', async () => {
  const response = await fetch(`${baseUrl}/api/v1/editorial/places`, {
    headers: { Authorization: `Bearer ${await createToken('unassigned-subject')}` },
  });
  assert.equal(response.status, 403);
});

test('only a publisher or administrator can document image rights', async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/assets/00000000-0000-4000-8000-000000000001/rights`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${await createToken('editor-subject')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        author: 'Author',
        source: 'Source',
        license: 'License',
        attribution: 'Attribution',
      }),
    },
  );
  assert.equal(response.status, 403);
});

test('only an administrator can assign editorial roles', async () => {
  const editorResponse = await fetch(`${baseUrl}/api/v1/editorial/users/new-editor`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${await createToken('editor-subject')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: 'new-editor@example.test',
      displayName: 'New editor',
      role: 'editor',
    }),
  });
  assert.equal(editorResponse.status, 403);

  const adminResponse = await fetch(`${baseUrl}/api/v1/editorial/users/new-editor`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${await createToken('admin-subject')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: 'new-editor@example.test',
      displayName: 'New editor',
      role: 'editor',
    }),
  });
  assert.equal(adminResponse.status, 200);
  assert.equal((await adminResponse.json()).role, 'editor');
});

async function createToken(subject) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);
}
