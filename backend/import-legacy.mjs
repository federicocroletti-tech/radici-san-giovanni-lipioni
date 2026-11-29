import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool } from './db.mjs';
import { RESOURCE_KINDS, splitContent, validateContent } from './content.mjs';

const rootDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDirectory = join(rootDirectory, 'src', 'assets', 'data');
const COLLECTION_FILES = {
  places: 'places.json',
  itineraries: 'itineraries.json',
  stories: 'stories.json',
  sources: 'sources.json',
  events: 'timeline.json',
};

export async function readLegacyContent(directory = dataDirectory) {
  const collections = {};
  for (const [resource, filename] of Object.entries(COLLECTION_FILES)) {
    collections[resource] = JSON.parse(await readFile(join(directory, filename), 'utf8'));
  }
  return collections;
}

export function analyzeLegacyContent(collections) {
  const errors = [];
  const records = [];
  const recordsById = new Map();

  for (const [resource, kind] of Object.entries(RESOURCE_KINDS)) {
    const items = collections[resource];
    if (!Array.isArray(items)) {
      errors.push(`${resource} must be a JSON array.`);
      continue;
    }
    for (const [index, original] of items.entries()) {
      const record = resource === 'events' ? { ...original } : original;
      const label = typeof record?.id === 'string' ? record.id : `${resource}[${index}]`;
      if (!record || typeof record !== 'object' || Array.isArray(record)) {
        errors.push(`${label} must be an object.`);
        continue;
      }
      if (typeof record.id !== 'string' || record.id.trim() === '') {
        errors.push(`${label} must have a non-empty id.`);
        continue;
      }
      if (recordsById.has(record.id)) {
        errors.push(`${record.id} is duplicated across content collections.`);
        continue;
      }
      errors.push(...validateContent(kind, record).map((error) => `${record.id}: ${error}`));
      recordsById.set(record.id, { kind, record });
      records.push({ resource, kind, record });
    }
  }

  const checkTarget = (source, targetId, allowedKinds, relation) => {
    const target = recordsById.get(targetId);
    if (!target || !allowedKinds.includes(target.kind)) {
      errors.push(`${source}: ${relation} references missing or incompatible id ${targetId}.`);
    }
  };
  for (const { kind, record } of records) {
    if (kind === 'place') {
      for (const id of record.relatedPlaceIds ?? []) {
        checkTarget(record.id, id, ['place'], 'relatedPlaceIds');
      }
    } else if (kind === 'itinerary') {
      for (const id of record.placeIds ?? []) {
        checkTarget(record.id, id, ['place'], 'placeIds');
      }
    } else if (kind === 'story') {
      for (const id of record.relatedPlaceIds ?? []) {
        checkTarget(record.id, id, ['place'], 'relatedPlaceIds');
      }
    } else if (kind === 'source') {
      for (const support of record.supports ?? []) {
        checkTarget(record.id, support.placeId, ['place'], 'supports.placeId');
      }
    } else if (kind === 'event') {
      for (const id of record.sourceIds ?? []) {
        checkTarget(record.id, id, ['source'], 'sourceIds');
      }
      if (record.placeId) checkTarget(record.id, record.placeId, ['place'], 'placeId');
    }
  }

  return {
    errors,
    records,
    counts: Object.fromEntries(
      Object.keys(RESOURCE_KINDS).map((resource) => [
        resource,
        records.filter((record) => record.resource === resource).length,
      ]),
    ),
  };
}

export async function importLegacyContent(pool, plan) {
  if (plan.errors.length) throw new Error('Legacy import cannot run while validation errors exist.');
  const client = await pool.connect();
  const requestId = `legacy-import-${new Date().toISOString()}`;
  const inserted = new Set();
  let skipped = 0;
  try {
    await client.query('BEGIN');
    for (const { kind, record } of plan.records) {
      const result = await client.query(
        `INSERT INTO content_items (id, kind, editorial_status, created_by, updated_by)
         VALUES ($1, $2, 'draft', 'legacy-json-import', 'legacy-json-import')
         ON CONFLICT (id) DO NOTHING
         RETURNING id`,
        [record.id, kind],
      );
      if (result.rowCount !== 1) {
        skipped++;
        continue;
      }
      inserted.add(record.id);
      const split = splitContent(kind, record);
      await client.query(
        'INSERT INTO content_documents (item_id, fields) VALUES ($1, $2::jsonb)',
        [record.id, JSON.stringify(split.fields)],
      );
      for (const [language, fields] of Object.entries(split.translations)) {
        await client.query(
          `INSERT INTO content_translations (item_id, language, fields)
           VALUES ($1, $2, $3::jsonb)`,
          [record.id, language, JSON.stringify(fields)],
        );
      }
      await client.query(
        `INSERT INTO audit_log
           (actor_subject, action, entity_kind, entity_id, after_state, comment, request_id)
         VALUES ('legacy-json-import', 'imported', $1, $2, $3::jsonb, $4, $5)`,
        [
          kind,
          record.id,
          JSON.stringify(record),
          'Imported additively from local JSON; status set to draft.',
          requestId,
        ],
      );
    }

    for (const { kind, record } of plan.records) {
      if (!inserted.has(record.id)) continue;
      const relations = splitContent(kind, record).relations;
      for (const relation of relations) {
        await client.query(
          `INSERT INTO content_relations
             (source_id, relation_type, target_id, position, metadata)
           VALUES ($1, $2, $3, $4, $5::jsonb)`,
          [
            record.id,
            relation.relationType,
            relation.targetId,
            relation.position,
            JSON.stringify(relation.metadata),
          ],
        );
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return { inserted: inserted.size, skipped, requestId };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const apply = process.argv.includes('--apply');
  const collections = await readLegacyContent();
  const plan = analyzeLegacyContent(collections);
  console.log(JSON.stringify({ counts: plan.counts, errors: plan.errors, mode: apply ? 'apply' : 'dry-run' }, null, 2));
  if (plan.errors.length) {
    process.exitCode = 1;
  } else if (apply) {
    const pool = createPool();
    try {
      const result = await importLegacyContent(pool, plan);
      console.log(JSON.stringify(result));
    } catch (error) {
      console.error('Legacy JSON import failed.', error);
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  }
}
