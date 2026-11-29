import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, test } from 'node:test';
import { FileAssetStorage, UploadValidationError } from '../asset-storage.mjs';
import { VercelBlobAssetStorage } from '../vercel-blob-storage.mjs';

let storageDirectory;

afterEach(async () => {
  if (storageDirectory) await rm(storageDirectory, { recursive: true, force: true });
  storageDirectory = undefined;
});

test('validates image bytes, normalizes the image, and stores under a generated key', async () => {
  storageDirectory = await mkdtemp(join(tmpdir(), 'radici-assets-'));
  const storage = new FileAssetStorage(storageDirectory);
  const image = await sharp({
    create: {
      width: 3,
      height: 2,
      channels: 4,
      background: { r: 20, g: 80, b: 140, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
  const id = '00000000-0000-4000-8000-000000000001';

  const result = await storage.save(id, image);
  const saved = await storage.read(result.storageKey);

  assert.equal(result.mimeType, 'image/png');
  assert.deepEqual(result.metadata, { width: 3, height: 2, mimeType: 'image/png' });
  assert.equal((await sharp(saved).metadata()).format, 'png');
  assert.equal(result.sha256.length, 64);
  assert.deepEqual(saved, await readFile(storage.resolve(result.storageKey)));
});

test('rejects SVG and invalid storage keys', async () => {
  storageDirectory = await mkdtemp(join(tmpdir(), 'radici-assets-'));
  const storage = new FileAssetStorage(storageDirectory);

  await assert.rejects(
    storage.save(
      '00000000-0000-4000-8000-000000000001',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    ),
    UploadValidationError,
  );
  assert.throws(() => storage.resolve('../outside.png'), /invalid/i);
});

test('rejects an oversized upload before decoding', async () => {
  storageDirectory = await mkdtemp(join(tmpdir(), 'radici-assets-'));
  const storage = new FileAssetStorage(storageDirectory);

  await assert.rejects(
    storage.save('00000000-0000-4000-8000-000000000001', Buffer.alloc(8 * 1024 * 1024 + 1)),
    UploadValidationError,
  );
});

test('stores normalized uploads privately and reads and deletes them by validated key', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const pathname = `editorial/${id}.png`;
  let stored;
  let deleted;
  const storage = new VercelBlobAssetStorage({
    async put(key, data, options) {
      assert.equal(key, pathname);
      assert.equal(options.access, 'private');
      assert.equal(options.allowOverwrite, false);
      stored = Buffer.from(data);
      return { pathname: key };
    },
    async get(key, options) {
      assert.equal(key, pathname);
      assert.equal(options.access, 'private');
      return { statusCode: 200, stream: new Blob([stored]).stream() };
    },
    async del(key) {
      deleted = key;
    },
  });
  const image = await sharp({
    create: {
      width: 3,
      height: 2,
      channels: 4,
      background: { r: 20, g: 80, b: 140, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  const result = await storage.save(id, image);

  assert.equal(result.storageKey, pathname);
  assert.deepEqual(await storage.read(result.storageKey), stored);
  await storage.remove(result.storageKey);
  assert.equal(deleted, pathname);
  await assert.rejects(storage.read('../outside.png'), /invalid/i);
});
