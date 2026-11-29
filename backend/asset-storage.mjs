import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;
const ALLOWED_TYPES = new Map([
  ['image/jpeg', { extension: 'jpg', encoder: 'jpeg' }],
  ['image/png', { extension: 'png', encoder: 'png' }],
  ['image/webp', { extension: 'webp', encoder: 'webp' }],
]);

export class UploadValidationError extends Error {}
export class UploadConflictError extends Error {}

export class FileAssetStorage {
  constructor(directory) {
    if (!directory) throw new Error('ASSET_STORAGE_DIR is required.');
    this.directory = resolve(directory);
  }

  async save(id, input) {
    const { output, mimeType, extension, metadata } = await normalizeImageUpload(id, input);
    const storageKey = `${id}.${extension}`;
    const destination = join(this.directory, storageKey);
    const temporary = join(this.directory, `.${id}-${randomUUID()}.tmp`);
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
    try {
      await writeFile(temporary, output, { flag: 'wx', mode: 0o600 });
      try {
        await link(temporary, destination);
      } catch (error) {
        if (error.code === 'EEXIST') {
          throw new UploadConflictError('This upload intent has already stored an image.');
        }
        throw error;
      }
      await rm(temporary, { force: true });
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }

    return {
      storageKey,
      mimeType,
      byteSize: output.length,
      sha256: createHash('sha256').update(output).digest('hex'),
      metadata,
    };
  }

  resolve(storageKey) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(storageKey)) {
      throw new Error('Stored asset key is invalid.');
    }
    const path = resolve(this.directory, storageKey);
    const relativePath = relative(this.directory, path);
    if (relativePath.startsWith(`..${sep}`) || relativePath === '..') {
      throw new Error('Stored asset path escaped the storage directory.');
    }
    return path;
  }

  async read(storageKey) {
    return readFile(this.resolve(storageKey));
  }

  async remove(storageKey) {
    await rm(this.resolve(storageKey), { force: true });
  }
}

export async function normalizeImageUpload(id, input) {
  if (!isUuid(id)) throw new UploadValidationError('The upload intent id is invalid.');
  if (!Buffer.isBuffer(input) || input.length === 0 || input.length > MAX_FILE_BYTES) {
    throw new UploadValidationError('The image must be between 1 byte and 8 MB.');
  }

  const detected = await fileTypeFromBuffer(input);
  const format = ALLOWED_TYPES.get(detected?.mime);
  if (!format) {
    throw new UploadValidationError('Only JPEG, PNG, and WebP images are accepted.');
  }

  let output;
  let metadata;
  try {
    const image = sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' });
    const dimensions = await image.metadata();
    if (
      !Number.isInteger(dimensions.width) ||
      !Number.isInteger(dimensions.height) ||
      dimensions.width < 1 ||
      dimensions.height < 1 ||
      dimensions.width * dimensions.height > MAX_IMAGE_PIXELS
    ) {
      throw new UploadValidationError('The image dimensions exceed the allowed limits.');
    }
    const encoded = await image.rotate().toFormat(format.encoder).toBuffer({
      resolveWithObject: true,
    });
    output = encoded.data;
    metadata = {
      width: encoded.info.width,
      height: encoded.info.height,
      mimeType: detected.mime,
    };
  } catch (error) {
    if (error instanceof UploadValidationError) throw error;
    if (error instanceof Error && error.name === 'Error') {
      throw new UploadValidationError('The image could not be decoded safely.');
    }
    throw error;
  }
  if (output.length > MAX_FILE_BYTES) {
    throw new UploadValidationError('The processed image exceeds the 8 MB limit.');
  }

  return {
    output,
    extension: format.extension,
    mimeType: detected.mime,
    metadata,
  };
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
