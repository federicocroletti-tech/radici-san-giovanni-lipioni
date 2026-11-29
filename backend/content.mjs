export const RESOURCE_KINDS = Object.freeze({
  places: 'place',
  itineraries: 'itinerary',
  stories: 'story',
  sources: 'source',
  events: 'event',
});

export const ENTITY_KIND = Symbol('editorialEntityKind');

export const LOCALIZED_FIELDS = Object.freeze({
  place: [
    'name',
    'shortDescription',
    'description',
    'historicalInterest',
    'architecturalInterest',
    'landscapeInterest',
    'curiosity',
    'sourceNotes',
    'alt',
    'imageCredit',
  ],
  itinerary: ['title', 'duration', 'difficulty', 'shortDescription', 'description'],
  story: ['title', 'excerpt', 'content', 'consentRequiredNotice'],
  source: ['title', 'citation'],
  event: ['title', 'summary'],
});

const RELATION_PROPERTIES = Object.freeze({
  place: ['relatedPlaceIds'],
  itinerary: ['placeIds'],
  story: ['relatedPlaceIds'],
  source: ['supports'],
  event: ['sourceIds', 'placeId'],
});

const LANGUAGES = ['it', 'en', 'fr'];

export function validateContent(kind, value) {
  const errors = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return ['Request body must be an object.'];
  }

  for (const field of LOCALIZED_FIELDS[kind]) {
    const translations = value[field];
    if (translations === undefined) continue;
    if (kind === 'source' && typeof translations === 'string') continue;
    if (!translations || typeof translations !== 'object' || Array.isArray(translations)) {
      errors.push(`${field} must contain localized text.`);
      continue;
    }
    for (const language of Object.keys(translations)) {
      if (!LANGUAGES.includes(language) || typeof translations[language] !== 'string') {
        errors.push(`${field}.${language} must be a string in it, en, or fr.`);
      }
    }
  }

  for (const field of RELATION_PROPERTIES[kind]) {
    if (field === 'placeId') {
      if (value[field] !== undefined && value[field] !== null && typeof value[field] !== 'string') {
        errors.push('placeId must be a string or null.');
      }
      continue;
    }
    if (value[field] !== undefined && !Array.isArray(value[field])) {
      errors.push(`${field} must be an array.`);
    }
  }

  for (const field of ['tags', 'relatedPlaceIds', 'placeIds', 'sourceIds']) {
    if (
      value[field] !== undefined &&
      (!Array.isArray(value[field]) || value[field].some((entry) => typeof entry !== 'string'))
    ) {
      errors.push(`${field} must be an array of strings.`);
    }
  }
  if (value.isVerifiedContent !== undefined && typeof value.isVerifiedContent !== 'boolean') {
    errors.push('isVerifiedContent must be a boolean.');
  }
  if (value.isMock !== undefined && typeof value.isMock !== 'boolean') {
    errors.push('isMock must be a boolean.');
  }
  if (kind === 'place' && value.image !== undefined) {
    const isLegacyAsset =
      typeof value.image === 'string' &&
      value.image.startsWith('assets/images/') &&
      !value.image.includes('..');
    const isUploadedAsset =
      typeof value.image === 'string' &&
      /^\/api\/v1\/public\/assets\/[0-9a-f-]{36}$/i.test(value.image);
    if (!isLegacyAsset && !isUploadedAsset) {
      errors.push('image must reference an existing local image or uploaded asset.');
    }
  }
  if (value.latitude !== undefined && !Number.isFinite(value.latitude)) {
    errors.push('latitude must be a finite number.');
  }
  if (value.longitude !== undefined && !Number.isFinite(value.longitude)) {
    errors.push('longitude must be a finite number.');
  }
  if (
    (value.latitude === undefined) !== (value.longitude === undefined) &&
    (value.latitude !== undefined || value.longitude !== undefined)
  ) {
    errors.push('latitude and longitude must be provided together.');
  }
  if (kind === 'source' && value.supports !== undefined) {
    if (
      !Array.isArray(value.supports) ||
      value.supports.some(
        (support) =>
          !support ||
          typeof support.placeId !== 'string' ||
          !Array.isArray(support.claims) ||
          support.claims.some((claim) => typeof claim !== 'string'),
      )
    ) {
      errors.push('supports must contain place ids and claim strings.');
    }
  }
  if (
    kind === 'itinerary' &&
    value.verificationStatus !== undefined &&
    !['unverified', 'field-verified'].includes(value.verificationStatus)
  ) {
    errors.push('verificationStatus must be unverified or field-verified.');
  }
  if (
    kind === 'place' &&
    value.sourceStatus !== undefined &&
    !['verified', 'to-verify', 'research'].includes(value.sourceStatus)
  ) {
    errors.push('sourceStatus must be verified, to-verify, or research.');
  }
  if (
    kind === 'event' &&
    value.sourceStatus !== undefined &&
    !['verified', 'to-verify', 'research'].includes(value.sourceStatus)
  ) {
    errors.push('sourceStatus must be verified, to-verify, or research.');
  }

  if (value.id !== undefined && (typeof value.id !== 'string' || value.id.length > 200)) {
    errors.push('id must be a string of at most 200 characters.');
  }

  return errors;
}

export function splitContent(kind, record) {
  const fields = { ...record };
  delete fields.id;
  delete fields.editorialStatus;
  delete fields.version;
  delete fields.createdAt;
  delete fields.updatedAt;
  delete fields.createdBy;
  delete fields.updatedBy;
  delete fields.archivedAt;

  const translations = {};
  for (const name of LOCALIZED_FIELDS[kind]) {
    const value = fields[name];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const language of LANGUAGES) {
        if (typeof value[language] === 'string') {
          translations[language] ??= {};
          translations[language][name] = value[language];
        }
      }
      delete fields[name];
    }
  }

  const relations = [];
  const addRelations = (property, relationType, values, mapTarget, mapMetadata = () => ({})) => {
    if (!Array.isArray(values)) return;
    values.forEach((value, position) => {
      const targetId = mapTarget(value);
      if (typeof targetId === 'string') {
        relations.push({
          relationType,
          targetId,
          position,
          metadata: mapMetadata(value),
        });
      }
    });
    delete fields[property];
  };

  if (kind === 'place') {
    addRelations('relatedPlaceIds', 'related-place', record.relatedPlaceIds, (id) => id);
  } else if (kind === 'itinerary') {
    addRelations('placeIds', 'itinerary-stop', record.placeIds, (id) => id);
  } else if (kind === 'story') {
    addRelations('relatedPlaceIds', 'story-place', record.relatedPlaceIds, (id) => id);
  } else if (kind === 'source') {
    addRelations(
      'supports',
      'source-place',
      record.supports,
      (support) => support?.placeId,
      (support) => ({ claims: support.claims ?? [] }),
    );
  } else if (kind === 'event') {
    addRelations('sourceIds', 'event-source', record.sourceIds, (id) => id);
    if (typeof record.placeId === 'string') {
      relations.push({
        relationType: 'event-place',
        targetId: record.placeId,
        position: 0,
        metadata: {},
      });
    }
    delete fields.placeId;
  }

  return { fields, translations, relations };
}

export function mergeContent(item, translations, relations) {
  const record = { id: item.id, ...item.fields };
  const translatedNames = new Set(translations.flatMap(({ fields }) => Object.keys(fields)));
  for (const name of translatedNames) {
    const localized = {};
    for (const { language, fields } of translations) {
      if (typeof fields[name] === 'string') localized[language] = fields[name];
    }
    record[name] = localized;
  }

  const ordered = (type) =>
    relations
      .filter((relation) => relation.relation_type === type)
      .sort((left, right) => left.position - right.position);

  if (item.kind === 'place') {
    record.relatedPlaceIds = ordered('related-place').map(({ target_id }) => target_id);
  } else if (item.kind === 'itinerary') {
    record.placeIds = ordered('itinerary-stop').map(({ target_id }) => target_id);
  } else if (item.kind === 'story') {
    record.relatedPlaceIds = ordered('story-place').map(({ target_id }) => target_id);
  } else if (item.kind === 'source') {
    record.supports = ordered('source-place').map(({ target_id, metadata }) => ({
      placeId: target_id,
      claims: metadata.claims ?? [],
    }));
  } else if (item.kind === 'event') {
    record.sourceIds = ordered('event-source').map(({ target_id }) => target_id);
    record.placeId = ordered('event-place')[0]?.target_id ?? null;
  }

  const mergedRecord = {
    ...record,
    editorialStatus: item.editorial_status,
    version: item.version,
  };
  Object.defineProperty(mergedRecord, ENTITY_KIND, { value: item.kind });
  return mergedRecord;
}

export function toPublicContent(record, resource) {
  const {
    editorialStatus: _editorialStatus,
    version: _version,
    ...publicRecord
  } = record;
  const kind = record[ENTITY_KIND] ?? RESOURCE_KINDS[resource];
  if (kind === 'source') {
    for (const field of ['title', 'citation']) {
      if (publicRecord[field] && typeof publicRecord[field] === 'object') {
        publicRecord[field] = publicRecord[field].it ?? '';
      }
    }
  }
  return publicRecord;
}
