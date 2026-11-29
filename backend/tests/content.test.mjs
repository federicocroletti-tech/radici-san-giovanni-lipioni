import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeContent, splitContent, toPublicContent, validateContent } from '../content.mjs';

test('stores translations per locale and reconstructs the legacy localized shape', () => {
  const place = {
    id: 'place-one',
    name: { it: 'Piazza', en: 'Square', fr: 'Place' },
    description: { it: 'Descrizione', en: 'Description', fr: 'Description' },
    category: 'community',
    image: 'assets/images/place.jpg',
    tags: [],
    relatedPlaceIds: ['place-two', 'place-three'],
    isVerifiedContent: false,
  };
  const split = splitContent('place', place);
  const merged = mergeContent(
    { id: place.id, kind: 'place', fields: split.fields, editorial_status: 'draft', version: 1 },
    Object.entries(split.translations).map(([language, fields]) => ({ language, fields })),
    [
      { relation_type: 'related-place', target_id: 'place-two', position: 0 },
      { relation_type: 'related-place', target_id: 'place-three', position: 1 },
    ],
  );

  assert.deepEqual(split.translations, {
    it: { name: 'Piazza', description: 'Descrizione' },
    en: { name: 'Square', description: 'Description' },
    fr: { name: 'Place', description: 'Description' },
  });
  assert.equal('relatedPlaceIds' in split.fields, false);
  assert.deepEqual(merged.name, place.name);
  assert.deepEqual(merged.relatedPlaceIds, place.relatedPlaceIds);
});

test('keeps source registry strings compatible for public readers', () => {
  const record = toPublicContent({
    id: 'source-one',
    title: { it: 'Titolo', en: 'Title', fr: 'Titre' },
    citation: { it: 'Citazione', en: 'Citation', fr: 'Citation' },
    editorialStatus: 'published',
    version: 3,
  }, 'sources');

  assert.deepEqual(record, { id: 'source-one', title: 'Titolo', citation: 'Citazione' });
});

test('rejects invalid language keys and unsafe image references', () => {
  const errors = validateContent('place', {
    name: { it: 'Luogo', de: 'Ort' },
    image: 'https://example.test/unsafe.svg',
    latitude: 42,
  });

  assert.ok(errors.some((error) => error.includes('name.de')));
  assert.ok(errors.some((error) => error.includes('image must reference')));
  assert.ok(errors.some((error) => error.includes('provided together')));
});
