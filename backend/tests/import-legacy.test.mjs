import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import {
  analyzeLegacyContent,
  importLegacyContent,
  readLegacyContent,
} from '../import-legacy.mjs';
import { runMigrations } from '../migrate.mjs';

const rootDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('dry-run validates and counts the current JSON without a database connection', async () => {
  const plan = analyzeLegacyContent(await readLegacyContent());

  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.counts, {
    places: 15,
    itineraries: 3,
    stories: 3,
    sources: 4,
    events: 2,
  });
});

test('dry-run reports duplicate ids and missing relationship targets', () => {
  const collections = {
    places: [
      { id: 'same', relatedPlaceIds: ['missing'] },
      { id: 'same' },
    ],
    itineraries: [],
    stories: [],
    sources: [],
    events: [],
  };

  const plan = analyzeLegacyContent(collections);
  assert.ok(plan.errors.some((error) => error.includes('duplicated across')));
  assert.ok(plan.errors.some((error) => error.includes('references missing')));
});

test('import is additive and idempotent for existing ids', async () => {
  const place = (id, relatedPlaceIds) => ({
    id,
    name: { it: 'Luogo', en: 'Place', fr: 'Lieu' },
    shortDescription: { it: 'Breve', en: 'Short', fr: 'Bref' },
    description: { it: 'Testo', en: 'Text', fr: 'Texte' },
    alt: { it: 'Alt', en: 'Alt', fr: 'Alt' },
    category: 'historic',
    image: 'assets/images/place.jpg',
    tags: [],
    relatedPlaceIds,
    isVerifiedContent: false,
  });
  const plan = analyzeLegacyContent({
    places: [place('place-one', ['place-two']), place('place-two', [])],
    itineraries: [],
    stories: [
      {
        id: 'story-one',
        title: { it: 'Titolo', en: 'Title', fr: 'Titre' },
        theme: 'memory',
        excerpt: { it: 'Estratto', en: 'Excerpt', fr: 'Extrait' },
        content: { it: 'Testo', en: 'Text', fr: 'Texte' },
        relatedPlaceIds: ['place-one'],
        isMock: true,
        consentRequiredNotice: { it: 'Avviso', en: 'Notice', fr: 'Avis' },
      },
    ],
    sources: [],
    events: [],
  });
  assert.deepEqual(plan.errors, []);

  const database = new PGlitePool();
  try {
    assert.equal((await runMigrations(database)).length, 1);
    assert.deepEqual(await runMigrations(database), []);
    const firstImport = await importLegacyContent(database, plan);
    const secondImport = await importLegacyContent(database, plan);
    assert.equal(firstImport.inserted, 3);
    assert.equal(firstImport.skipped, 0);
    assert.match(firstImport.requestId, /^legacy-import-/);
    assert.equal(secondImport.inserted, 0);
    assert.equal(secondImport.skipped, 3);
    assert.match(secondImport.requestId, /^legacy-import-/);
    assert.equal((await database.query('SELECT count(*)::integer AS count FROM content_documents')).rows[0].count, 3);
    assert.equal((await database.query('SELECT count(*)::integer AS count FROM content_relations')).rows[0].count, 2);
    assert.equal(
      (await database.query(`SELECT count(*)::integer AS count FROM content_items
        WHERE editorial_status != 'draft'`)).rows[0].count,
      0,
    );
    assert.equal(
      (await database.query('SELECT count(*)::integer AS count FROM audit_log')).rows[0].count,
      3,
    );
  } finally {
    await database.end();
  }
});

test('migration schema records workflow, translations, relationships, and audit history', async () => {
  const schema = await readFile(
    join(rootDirectory, 'backend', 'migrations', '001_editorial_schema.sql'),
    'utf8',
  );
  for (const requiredTable of [
    'content_items',
    'content_translations',
    'content_relations',
    'editorial_users',
    'editorial_assets',
    'audit_log',
  ]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${requiredTable}`));
  }
  assert.match(schema, /'draft', 'review', 'approved', 'published', 'archived'/);
});

class PGlitePool {
  database = new PGlite();

  async query(sql, parameters) {
    if (parameters) return this.database.query(sql, parameters);
    if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(sql.trim())) {
      await this.database.exec(sql);
      return { rows: [], rowCount: 0 };
    }
    if (sql.split(';').filter((statement) => statement.trim()).length > 1) {
      await this.database.exec(sql);
      return { rows: [], rowCount: 0 };
    }
    return this.database.query(sql);
  }

  async connect() {
    return {
      query: (sql, parameters) => this.query(sql, parameters),
      release() {},
    };
  }

  async end() {
    await this.database.close();
  }
}
