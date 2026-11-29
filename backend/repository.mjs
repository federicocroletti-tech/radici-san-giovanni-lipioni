import { randomUUID } from 'node:crypto';
import { ENTITY_KIND, mergeContent, RESOURCE_KINDS, splitContent } from './content.mjs';

export class RepositoryError extends Error {
  constructor(status, title, detail) {
    super(detail);
    this.status = status;
    this.title = title;
  }
}

export class PostgresEditorialRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async findActiveUser(subject) {
    const result = await this.pool.query(
      'SELECT role FROM editorial_users WHERE subject = $1 AND active = true',
      [subject],
    );
    return result.rows[0] ?? null;
  }

  async listEditorialUsers() {
    const result = await this.pool.query(
      `SELECT subject, email, display_name, role, active, created_at, updated_at
       FROM editorial_users ORDER BY email, subject`,
    );
    return result.rows;
  }

  async upsertEditorialUser(subject, user, actor, requestId) {
    return this.withTransaction(async (client) => {
      const current = await client.query(
        `SELECT subject, email, display_name, role, active
         FROM editorial_users WHERE subject = $1 FOR UPDATE`,
        [subject],
      );
      await client.query(
        `INSERT INTO editorial_users (subject, email, display_name, role, active)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (subject) DO UPDATE
         SET email = EXCLUDED.email, display_name = EXCLUDED.display_name,
             role = EXCLUDED.role, active = EXCLUDED.active, updated_at = now()`,
        [subject, user.email, user.displayName, user.role, user.active],
      );
      const saved = await client.query(
        `SELECT subject, email, display_name, role, active, created_at, updated_at
         FROM editorial_users WHERE subject = $1`,
        [subject],
      );
      await this.writeAudit(
        client,
        actor,
        current.rowCount ? 'editorial-user-updated' : 'editorial-user-created',
        'user',
        subject,
        current.rows[0] ?? null,
        saved.rows[0],
        requestId,
      );
      return saved.rows[0];
    });
  }

  async listPublic(resource, { limit = 100, offset = 0 } = {}) {
    const kind = kindFor(resource);
    const result = await this.pool.query(
      `SELECT id FROM content_items
       WHERE kind = $1 AND editorial_status = 'published'
       ORDER BY updated_at DESC, id
       LIMIT $2 OFFSET $3`,
      [kind, limit, offset],
    );
    return Promise.all(result.rows.map(({ id }) => this.getRecord(id)));
  }

  async listEditorial(resource, { status, limit = 100, offset = 0 } = {}) {
    const kind = kindFor(resource);
    const result = await this.pool.query(
      `SELECT id FROM content_items
       WHERE kind = $1 AND ($2::text IS NULL OR editorial_status = $2)
       ORDER BY updated_at DESC, id
       LIMIT $3 OFFSET $4`,
      [kind, status ?? null, limit, offset],
    );
    return Promise.all(result.rows.map(({ id }) => this.getRecord(id)));
  }

  async getRecord(id, client = this.pool) {
    const result = await client.query(
      `SELECT item.id, item.kind, item.editorial_status, item.version,
              document.fields,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object('language', translation.language, 'fields', translation.fields))
                FROM content_translations AS translation WHERE translation.item_id = item.id
              ), '[]'::jsonb) AS translations,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'relation_type', relation.relation_type,
                  'target_id', relation.target_id,
                  'position', relation.position,
                  'metadata', relation.metadata
                ) ORDER BY relation.position)
                FROM content_relations AS relation WHERE relation.source_id = item.id
              ), '[]'::jsonb) AS relations
       FROM content_items AS item
       JOIN content_documents AS document ON document.item_id = item.id
       WHERE item.id = $1`,
      [id],
    );
    const row = result.rows[0];
    if (!row) throw new RepositoryError(404, 'Not found', 'The editorial content does not exist.');
    return mergeContent(row, row.translations, row.relations);
  }

  async create(resource, record, actor, requestId) {
    const kind = kindFor(resource);
    const id = typeof record.id === 'string' && record.id.length > 0 ? record.id : randomUUID();
    const content = { ...record, id };
    const split = splitContent(kind, content);

    return this.withTransaction(async (client) => {
      try {
        await client.query(
          `INSERT INTO content_items (id, kind, created_by, updated_by)
           VALUES ($1, $2, $3, $3)`,
          [id, kind, actor],
        );
      } catch (error) {
        if (error.code === '23505') {
          throw new RepositoryError(409, 'Conflict', 'An item with this id already exists.');
        }
        throw error;
      }
      await this.writeContent(client, id, split);
      const created = await this.getRecord(id, client);
      await this.writeAudit(client, actor, 'created', kind, id, null, created, requestId);
      return created;
    });
  }

  async update(resource, id, record, expectedVersion, actor, requestId) {
    const kind = kindFor(resource);
    if (!Number.isInteger(expectedVersion)) {
      throw new RepositoryError(428, 'Precondition required', 'An If-Match version is required.');
    }

    return this.withTransaction(async (client) => {
      const previous = await this.getRecord(id, client);
      if (previous[ENTITY_KIND] !== kind) {
        throw new RepositoryError(404, 'Not found', 'The content does not exist in this resource.');
      }
      if (previous.editorialStatus !== 'draft') {
        throw new RepositoryError(
          409,
          'Conflict',
          'Only draft content can be edited; return it to draft through the workflow first.',
        );
      }
      if (previous.version !== expectedVersion) {
        throw new RepositoryError(412, 'Precondition failed', 'The item has changed since it was read.');
      }
      const split = splitContent(kind, { ...record, id });
      const changed = await client.query(
        `UPDATE content_items
         SET version = version + 1, updated_at = now(), updated_by = $3
         WHERE id = $1 AND kind = $2 AND version = $4`,
        [id, kind, actor, expectedVersion],
      );
      if (changed.rowCount !== 1) {
        throw new RepositoryError(412, 'Precondition failed', 'The item has changed since it was read.');
      }
      await this.writeContent(client, id, split);
      const updated = await this.getRecord(id, client);
      await this.writeAudit(client, actor, 'updated', kind, id, previous, updated, requestId);
      return updated;
    });
  }

  async transition(resource, id, nextStatus, actor, requestId, expectedVersion, comment) {
    const kind = kindFor(resource);
    if (!Number.isInteger(expectedVersion)) {
      throw new RepositoryError(428, 'Precondition required', 'An If-Match version is required.');
    }
    return this.withTransaction(async (client) => {
      const previous = await this.getRecord(id, client);
      if (previous[ENTITY_KIND] !== kind) {
        throw new RepositoryError(404, 'Not found', 'The content does not exist in this resource.');
      }
      if (previous.version !== expectedVersion) {
        throw new RepositoryError(412, 'Precondition failed', 'The item has changed since it was read.');
      }
      const archivedAt = nextStatus === 'archived' ? 'now()' : 'NULL';
      const result = await client.query(
        `UPDATE content_items
         SET editorial_status = $2, version = version + 1, updated_at = now(),
             updated_by = $3, archived_at = ${archivedAt}
         WHERE id = $1 AND kind = $4 AND version = $5`,
        [id, nextStatus, actor, kind, expectedVersion],
      );
      if (result.rowCount !== 1) {
        throw new RepositoryError(412, 'Precondition failed', 'The item has changed since it was read.');
      }
      const updated = await this.getRecord(id, client);
      await this.writeAudit(
        client,
        actor,
        `status:${previous.editorialStatus}->${nextStatus}`,
        kind,
        id,
        previous,
        updated,
        requestId,
        comment,
      );
      return updated;
    });
  }

  async history(resource, id) {
    const kind = kindFor(resource);
    await this.getRecord(id);
    const result = await this.pool.query(
      `SELECT actor_subject, action, entity_kind, entity_id, before_state, after_state, request_id, created_at
       FROM audit_log WHERE entity_kind = $1 AND entity_id = $2
       ORDER BY created_at DESC, id DESC`,
      [kind, id],
    );
    return result.rows;
  }

  async createUploadIntent(actor, metadata) {
    const id = randomUUID();
    const storageKey = `${id}.pending`;
    const result = await this.pool.query(
      `WITH asset AS (
         INSERT INTO editorial_assets (id, storage_key, mime_type, byte_size, sha256, status, metadata, created_by)
         VALUES ($1, $2, 'image/png', 1, 'pending', 'pending', $3::jsonb, $4)
         RETURNING id
       )
       INSERT INTO asset_upload_intents (asset_id, expires_at)
       SELECT id, now() + interval '10 minutes' FROM asset
       RETURNING asset_id, expires_at`,
      [
        id,
        storageKey,
        JSON.stringify({ ...metadata, rightsStatus: 'rights-unverified' }),
        actor,
      ],
    );
    return {
      id,
      uploadUrl: `/api/v1/assets/${id}/content`,
      expiresAt: result.rows[0].expires_at,
    };
  }

  async canUploadAsset(id, actor) {
    const result = await this.pool.query(
      `SELECT 1 FROM editorial_assets AS asset
       JOIN asset_upload_intents AS intent ON intent.asset_id = asset.id
       WHERE asset.id = $1 AND asset.created_by = $2 AND asset.status = 'pending'
         AND intent.completed_at IS NULL AND intent.expires_at > now()`,
      [id, actor],
    );
    return result.rowCount === 1;
  }

  async completeAssetUpload(id, actor, file, requestId) {
    return this.withTransaction(async (client) => {
      const intent = await client.query(
        `SELECT asset.metadata FROM editorial_assets AS asset
         JOIN asset_upload_intents AS upload ON upload.asset_id = asset.id
         WHERE asset.id = $1 AND asset.created_by = $2 AND asset.status = 'pending'
           AND upload.completed_at IS NULL AND upload.expires_at > now()
         FOR UPDATE`,
        [id, actor],
      );
      if (intent.rowCount !== 1) {
        throw new RepositoryError(404, 'Not found', 'The upload intent is missing, expired, or already used.');
      }

      const metadata = {
        ...intent.rows[0].metadata,
        ...file.metadata,
        rightsStatus: 'rights-unverified',
      };
      await client.query(
        `UPDATE editorial_assets
         SET storage_key = $2, mime_type = $3, byte_size = $4, sha256 = $5,
             status = 'ready', metadata = $6::jsonb
         WHERE id = $1`,
        [id, file.storageKey, file.mimeType, file.byteSize, file.sha256, JSON.stringify(metadata)],
      );
      await client.query(
        'UPDATE asset_upload_intents SET completed_at = now() WHERE asset_id = $1',
        [id],
      );
      await this.writeAudit(
        client,
        actor,
        'asset-uploaded',
        'asset',
        id,
        null,
        { id, mimeType: file.mimeType, byteSize: file.byteSize, sha256: file.sha256 },
        requestId,
      );
      return { id, url: `/api/v1/public/assets/${id}`, metadata };
    });
  }

  async updateAssetRights(id, actor, rights, requestId) {
    return this.withTransaction(async (client) => {
      const result = await client.query(
        `SELECT metadata FROM editorial_assets WHERE id = $1 AND status = 'ready' FOR UPDATE`,
        [id],
      );
      if (result.rowCount !== 1) {
        throw new RepositoryError(404, 'Not found', 'The uploaded image is not available.');
      }
      const before = result.rows[0].metadata;
      const after = {
        ...before,
        ...rights,
        rightsStatus: 'rights-documented',
      };
      await client.query('UPDATE editorial_assets SET metadata = $2::jsonb WHERE id = $1', [
        id,
        JSON.stringify(after),
      ]);
      await this.writeAudit(
        client,
        actor,
        'asset-rights-documented',
        'asset',
        id,
        before,
        after,
        requestId,
      );
      return { id, metadata: after };
    });
  }

  async isPublishableImage(url) {
    if (typeof url !== 'string') return false;
    const assetId = url.match(/^\/api\/v1\/public\/assets\/([0-9a-f-]{36})$/i)?.[1];
    if (!assetId) return false;
    const result = await this.pool.query(
      `SELECT 1 FROM editorial_assets
       WHERE id = $1 AND status = 'ready'
         AND metadata->>'rightsStatus' = 'rights-documented'
         AND metadata->>'author' <> ''
         AND metadata->>'source' <> ''
         AND metadata->>'license' <> ''
         AND metadata->>'attribution' <> ''`,
      [assetId],
    );
    return result.rowCount === 1;
  }

  async hasVerifiedSourceSupport(placeId) {
    const result = await this.pool.query(
      `SELECT 1 FROM content_relations AS relation
       JOIN content_items AS source ON source.id = relation.source_id
       WHERE relation.relation_type = 'source-place' AND relation.target_id = $1
         AND source.kind = 'source' AND source.editorial_status IN ('approved', 'published')
         AND jsonb_typeof(relation.metadata->'claims') = 'array'
         AND jsonb_array_length(relation.metadata->'claims') > 0
       LIMIT 1`,
      [placeId],
    );
    return result.rowCount === 1;
  }

  async hasVerifiedItineraryStops(itineraryId) {
    const result = await this.pool.query(
      `SELECT count(*)::integer AS total,
              count(*) FILTER (
                WHERE place.kind = 'place'
                  AND document.fields->>'coordinateStatus' = 'field-verified'
                  AND (document.fields->>'latitude') IS NOT NULL
                  AND (document.fields->>'longitude') IS NOT NULL
              )::integer AS verified
       FROM content_relations AS relation
       JOIN content_items AS place ON place.id = relation.target_id
       JOIN content_documents AS document ON document.item_id = place.id
       WHERE relation.source_id = $1 AND relation.relation_type = 'itinerary-stop'`,
      [itineraryId],
    );
    return result.rows[0].total > 0 && result.rows[0].total === result.rows[0].verified;
  }

  async hasPublishableEventSources(eventId) {
    const result = await this.pool.query(
      `SELECT count(*)::integer AS total,
              count(*) FILTER (
                WHERE source.kind = 'source'
                  AND source.editorial_status IN ('approved', 'published')
              )::integer AS verified
       FROM content_relations AS relation
       JOIN content_items AS source ON source.id = relation.target_id
       WHERE relation.source_id = $1 AND relation.relation_type = 'event-source'`,
      [eventId],
    );
    return result.rows[0].total > 0 && result.rows[0].total === result.rows[0].verified;
  }

  async getPublicAsset(id) {
    const result = await this.pool.query(
      `SELECT asset.storage_key, asset.mime_type
       FROM editorial_assets AS asset
       WHERE asset.id = $1 AND asset.status = 'ready'
         AND EXISTS (
           SELECT 1 FROM content_items AS item
           JOIN content_documents AS document ON document.item_id = item.id
           WHERE item.editorial_status = 'published'
             AND document.fields->>'image' = '/api/v1/public/assets/' || asset.id::text
         )`,
      [id],
    );
    return result.rows[0] ?? null;
  }

  async writeContent(client, id, { fields, translations, relations }) {
    await client.query(
      `INSERT INTO content_documents (item_id, fields) VALUES ($1, $2::jsonb)
       ON CONFLICT (item_id) DO UPDATE SET fields = EXCLUDED.fields`,
      [id, JSON.stringify(fields)],
    );
    await client.query('DELETE FROM content_translations WHERE item_id = $1', [id]);
    for (const [language, localizedFields] of Object.entries(translations)) {
      await client.query(
        `INSERT INTO content_translations (item_id, language, fields)
         VALUES ($1, $2, $3::jsonb)`,
        [id, language, JSON.stringify(localizedFields)],
      );
    }
    await client.query('DELETE FROM content_relations WHERE source_id = $1', [id]);
    for (const relation of relations) {
      await client.query(
        `INSERT INTO content_relations
           (source_id, relation_type, target_id, position, metadata)
         VALUES ($1, $2, $3, $4, $5::jsonb)`,
        [
          id,
          relation.relationType,
          relation.targetId,
          relation.position,
          JSON.stringify(relation.metadata),
        ],
      );
    }
  }

  async writeAudit(client, actor, action, kind, id, before, after, requestId, comment = null) {
    await client.query(
      `INSERT INTO audit_log
         (actor_subject, action, entity_kind, entity_id, before_state, after_state, comment, request_id)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)`,
      [
        actor,
        action,
        kind,
        id,
        before === null ? null : JSON.stringify(before),
        after === null ? null : JSON.stringify(after),
        comment,
        requestId,
      ],
    );
  }

  async withTransaction(operation) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      if (error.code === '23503' || error.code === '23514') {
        throw new RepositoryError(
          422,
          'Invalid content relationship',
          'A referenced record or field value is invalid.',
        );
      }
      if (error.code === '23505') {
        throw new RepositoryError(409, 'Conflict', 'The requested relationship already exists.');
      }
      throw error;
    } finally {
      client.release();
    }
  }
}

function kindFor(resource) {
  const kind = RESOURCE_KINDS[resource];
  if (!kind) throw new RepositoryError(404, 'Not found', 'The content resource does not exist.');
  return kind;
}
