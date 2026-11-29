import { createHash } from 'node:crypto';
import { del, get, put } from '@vercel/blob';
import { normalizeImageUpload } from './asset-storage.mjs';

const STORAGE_KEY_PATTERN =
  /^editorial\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

export class VercelBlobAssetStorage {
  constructor(blob = { put, get, del }) {
    this.blob = blob;
  }

  async save(id, input) {
    const { output, extension, mimeType, metadata } = await normalizeImageUpload(id, input);
    const storageKey = `editorial/${id}.${extension}`;
    const result = await this.blob.put(storageKey, output, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: mimeType,
    });

    return {
      storageKey: result.pathname,
      mimeType,
      byteSize: output.length,
      sha256: createHash('sha256').update(output).digest('hex'),
      metadata,
    };
  }

  async read(storageKey) {
    if (!STORAGE_KEY_PATTERN.test(storageKey)) {
      throw new Error('Stored asset key is invalid.');
    }
    const result = await this.blob.get(storageKey, { access: 'private' });
    if (!result || result.statusCode !== 200) {
      throw new Error('Stored asset could not be read.');
    }
    return Buffer.from(await new Response(result.stream).arrayBuffer());
  }

  async remove(storageKey) {
    if (!STORAGE_KEY_PATTERN.test(storageKey)) {
      throw new Error('Stored asset key is invalid.');
    }
    await this.blob.del(storageKey);
  }
}
