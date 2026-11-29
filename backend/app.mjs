import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { ENTITY_KIND, RESOURCE_KINDS, validateContent, toPublicContent } from './content.mjs';
import { RepositoryError } from './repository.mjs';
import { requireRoles } from './auth.mjs';
import { UploadConflictError, UploadValidationError } from './asset-storage.mjs';

const EDITORIAL_ROLES = ['editor', 'reviewer', 'publisher', 'admin'];
const TRANSITIONS = {
  draft: {
    review: ['editor', 'admin'],
    archived: ['admin'],
  },
  review: {
    draft: ['editor', 'reviewer', 'admin'],
    approved: ['reviewer', 'admin'],
    archived: ['admin'],
  },
  approved: {
    draft: ['reviewer', 'admin'],
    published: ['publisher', 'admin'],
    archived: ['admin'],
  },
  published: {
    archived: ['admin'],
  },
  archived: {
    draft: ['admin'],
  },
};

export function createEditorialApp({ repository, authenticate, assetStorage }) {
  if (!repository || typeof authenticate !== 'function' || !assetStorage) {
    throw new Error('An editorial repository, OIDC middleware, and asset storage are required.');
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use((request, response, next) => {
    const configuredOrigins =
      process.env['EDITORIAL_CORS_ORIGINS']
        ?.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean) ?? [];
    const allowedOrigins = new Set([
      'http://localhost:4200',
      'https://radici-san-giovanni-lipioni.onrender.com',
      ...configuredOrigins,
    ]);
    const origin = request.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      response.set('Access-Control-Allow-Origin', origin);
      response.set('Vary', 'Origin');
      response.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-Match');
      response.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (request.method === 'OPTIONS') {
      response.status(origin && allowedOrigins.has(origin) ? 204 : 403).end();
      return;
    }
    next();
  });
  app.use((request, response, next) => {
    request.requestId = randomUUID();
    response.set('X-Request-Id', request.requestId);
    next();
  });
  app.use(express.json({ limit: '1mb', strict: true }));
  app.use(
    '/api/v1',
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
  );

  app.get('/health/live', (_request, response) => response.status(200).json({ status: 'ok' }));

  app.get('/api/v1/public/:resource', async (request, response, next) => {
    try {
      const { limit, offset } = readPagination(request);
      const records = await repository.listPublic(request.params.resource, { limit, offset });
      response.json(records.map((record) => toPublicContent(record, request.params.resource)));
    } catch (error) {
      next(error);
    }
  });

  app.post(
    '/api/v1/assets/upload-intents',
    authenticate,
    requireRoles('editor', 'admin'),
    async (request, response, next) => {
      try {
        const metadata = readAssetMetadata(request.body, false);
        response.status(201).json(
          await repository.createUploadIntent(request.auth.subject, metadata),
        );
      } catch (error) {
        next(error);
      }
    },
  );
  app.post(
    '/api/v1/assets/:id/content',
    authenticate,
    requireRoles('editor', 'admin'),
    express.raw({ type: '*/*', limit: '8mb' }),
    async (request, response, next) => {
      try {
        if (!isUuid(request.params.id)) {
          throw new RepositoryError(404, 'Not found', 'The upload intent does not exist.');
        }
        if (!(await repository.canUploadAsset(request.params.id, request.auth.subject))) {
          throw new RepositoryError(404, 'Not found', 'The upload intent is missing, expired, or already used.');
        }
        const file = await assetStorage.save(request.params.id, request.body);
        try {
          response.status(201).json(
            await repository.completeAssetUpload(
              request.params.id,
              request.auth.subject,
              file,
              request.requestId,
            ),
          );
        } catch (error) {
          await assetStorage.remove(file.storageKey);
          throw error;
        }
      } catch (error) {
        next(error);
      }
    },
  );
  app.patch(
    '/api/v1/assets/:id/rights',
    authenticate,
    requireRoles('publisher', 'admin'),
    async (request, response, next) => {
      try {
        if (!isUuid(request.params.id)) {
          throw new RepositoryError(404, 'Not found', 'The image asset does not exist.');
        }
        const rights = readAssetMetadata(request.body, true);
        response.json(
          await repository.updateAssetRights(
            request.params.id,
            request.auth.subject,
            rights,
            request.requestId,
          ),
        );
      } catch (error) {
        next(error);
      }
    },
  );
  app.get('/api/v1/public/assets/:id', async (request, response, next) => {
    try {
      if (!isUuid(request.params.id)) {
        throw new RepositoryError(404, 'Not found', 'The image asset does not exist.');
      }
      const asset = await repository.getPublicAsset(request.params.id);
      if (!asset) throw new RepositoryError(404, 'Not found', 'The image asset is not public.');
      response.set({
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Content-Disposition': `inline; filename="${request.params.id}"`,
      });
      response.type(asset.mime_type);
      response.sendFile(assetStorage.resolve(asset.storage_key), (error) => {
        if (error) next(error);
      });
    } catch (error) {
      next(error);
    }
  });

  const editorial = express.Router();
  editorial.use(authenticate);
  editorial.get('/me', (request, response) => {
    response.json(request.auth);
  });
  editorial.get('/users', requireRoles('admin'), async (_request, response, next) => {
    try {
      response.json(await repository.listEditorialUsers());
    } catch (error) {
      next(error);
    }
  });
  editorial.put('/users/:subject', requireRoles('admin'), async (request, response, next) => {
    try {
      const user = readEditorialUser(request.body);
      if (
        request.params.subject === request.auth.subject &&
        (!user.active || user.role !== 'admin')
      ) {
        throw new RepositoryError(409, 'Invalid user change', 'An administrator cannot remove their own administrator access.');
      }
      response.json(
        await repository.upsertEditorialUser(
          request.params.subject,
          user,
          request.auth.subject,
          request.requestId,
        ),
      );
    } catch (error) {
      next(error);
    }
  });
  editorial.get(
    '/:resource',
    requireRoles(...EDITORIAL_ROLES),
    async (request, response, next) => {
      try {
        const { limit, offset } = readPagination(request);
        const status = request.query['status'];
        if (status !== undefined && !isEditorialStatus(status)) {
          throw new RepositoryError(400, 'Invalid request', 'status is not a valid editorial status.');
        }
        response.json(
          await repository.listEditorial(request.params.resource, {
            status,
            limit,
            offset,
          }),
        );
      } catch (error) {
        next(error);
      }
    },
  );
  editorial.post(
    '/:resource',
    requireRoles('editor', 'admin'),
    async (request, response, next) => {
      try {
        const kind = kindForResource(request.params.resource);
        const errors = validateContent(kind, request.body);
        if (errors.length) {
          throw new RepositoryError(422, 'Invalid content', errors.join(' '));
        }
        const created = await repository.create(
          request.params.resource,
          request.body,
          request.auth.subject,
          request.requestId,
        );
        response.set('ETag', `"${created.version}"`);
        response.location(`/api/v1/editorial/${request.params.resource}/${created.id}`);
        response.status(201).json(created);
      } catch (error) {
        next(error);
      }
    },
  );
  editorial.get(
    '/:resource/:id',
    requireRoles(...EDITORIAL_ROLES),
    async (request, response, next) => {
      try {
        const record = await repository.getRecord(request.params.id);
        assertResourceKind(request.params.resource, record);
        response.set('ETag', `"${record.version}"`);
        response.json(record);
      } catch (error) {
        next(error);
      }
    },
  );
  editorial.put(
    '/:resource/:id',
    requireRoles('editor', 'admin'),
    async (request, response, next) => {
      try {
        const kind = kindForResource(request.params.resource);
        const errors = validateContent(kind, request.body);
        if (errors.length) {
          throw new RepositoryError(422, 'Invalid content', errors.join(' '));
        }
        const record = await repository.update(
          request.params.resource,
          request.params.id,
          request.body,
          readIfMatch(request),
          request.auth.subject,
          request.requestId,
        );
        response.set('ETag', `"${record.version}"`);
        response.json(record);
      } catch (error) {
        next(error);
      }
    },
  );
  editorial.delete(
    '/:resource/:id',
    requireRoles('admin'),
    async (request, response, next) => {
      try {
        const record = await repository.getRecord(request.params.id);
        assertResourceKind(request.params.resource, record);
        const archived = await applyTransition(
          repository,
          record,
          'archived',
          request,
          request.body?.comment,
        );
        response.set('ETag', `"${archived.version}"`);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );
  editorial.post(
    '/:resource/:id/transitions',
    requireRoles(...EDITORIAL_ROLES),
    async (request, response, next) => {
      try {
        const record = await repository.getRecord(request.params.id);
        assertResourceKind(request.params.resource, record);
        const { to, comment } = request.body ?? {};
        if (!isEditorialStatus(to)) {
          throw new RepositoryError(400, 'Invalid transition', 'to is not a valid editorial status.');
        }
        const updated = await applyTransition(repository, record, to, request, comment);
        response.set('ETag', `"${updated.version}"`);
        response.json(updated);
      } catch (error) {
        next(error);
      }
    },
  );
  editorial.get(
    '/:resource/:id/history',
    requireRoles('reviewer', 'publisher', 'admin'),
    async (request, response, next) => {
      try {
        const record = await repository.getRecord(request.params.id);
        assertResourceKind(request.params.resource, record);
        response.json(await repository.history(request.params.resource, request.params.id));
      } catch (error) {
        next(error);
      }
    },
  );
  app.use('/api/v1/editorial', editorial);

  app.use((request, _response, next) => {
    next(new RepositoryError(404, 'Not found', `No route for ${request.method} ${request.path}.`));
  });
  app.use((error, request, response, _next) => {
    const status = error instanceof RepositoryError ? error.status : getHttpErrorStatus(error);
    if (status >= 500) {
      console.error('Editorial API request failed.', {
        requestId: request.requestId,
        error,
      });
    }
    response.status(status).type('application/problem+json').json({
      title: error instanceof RepositoryError ? error.title : status === 413 ? 'Payload too large' : 'Request failed',
      status,
      detail:
        error instanceof RepositoryError
          ? error.message
          : error instanceof UploadValidationError
            ? error.message
          : status === 400
            ? 'The request body is malformed.'
            : status === 413
              ? 'The request body exceeds the allowed size.'
              : 'The server could not complete the request.',
      requestId: request.requestId,
    });
  });

  return app;
}

async function applyTransition(repository, record, nextStatus, request, comment) {
  const allowedRoles = TRANSITIONS[record.editorialStatus]?.[nextStatus];
  if (!allowedRoles?.includes(request.auth.role)) {
    throw new RepositoryError(
      409,
      'Invalid transition',
      `The role ${request.auth.role} cannot move ${record.editorialStatus} to ${nextStatus}.`,
    );
  }
  if (['approved', 'published'].includes(nextStatus)) {
    const issues = publicationReadinessIssues(record, nextStatus);
    const kind = record[ENTITY_KIND] ?? record.kind;
    if (kind === 'place') {
      if (!(await repository.isPublishableImage(record.image))) {
        issues.push('A place image must be uploaded and have documented rights.');
      }
      if (!(await repository.hasVerifiedSourceSupport(record.id))) {
        issues.push('A place requires a registered supporting source claim.');
      }
    } else if (
      kind === 'itinerary' &&
      !(await repository.hasVerifiedItineraryStops(record.id))
    ) {
      issues.push('Every itinerary stop must have field-verified coordinates.');
    } else if (
      kind === 'event' &&
      !(await repository.hasPublishableEventSources(record.id))
    ) {
      issues.push('An event requires approved or published source records.');
    }
    if (issues.length) {
      throw new RepositoryError(422, 'Content is not ready', issues.join(' '));
    }
  }
  if ((nextStatus === 'draft' || nextStatus === 'archived') && !isNonEmptyString(comment)) {
    throw new RepositoryError(422, 'Comment required', 'A reason is required for this transition.');
  }
  return repository.transition(
    request.params.resource,
    record.id,
    nextStatus,
    request.auth.subject,
    request.requestId,
    readIfMatch(request),
    comment,
  );
}

function publicationReadinessIssues(record, status) {
  if (status === 'draft' || status === 'review') return [];
  const issues = [];
  const kind = record[ENTITY_KIND] ?? record.kind;
  const localized = {
    place: ['name', 'shortDescription', 'description', 'alt'],
    itinerary: ['title', 'duration', 'difficulty', 'shortDescription', 'description'],
    story: ['title', 'excerpt', 'content', 'consentRequiredNotice'],
    source: ['title', 'citation'],
    event: ['title', 'summary'],
  }[kind];

  for (const field of localized) {
    for (const language of ['it', 'en', 'fr']) {
      if (!isNonEmptyString(record[field]?.[language])) {
        issues.push(`${field}.${language} is required before publication.`);
      }
    }
  }
  if (kind === 'place') {
    if (record.sourceStatus !== 'verified' || record.isVerifiedContent !== true) {
      issues.push('A place must have verified source and editorial content.');
    }
    if (
      record.coordinateStatus !== 'field-verified' ||
      !Number.isFinite(record.latitude) ||
      !Number.isFinite(record.longitude) ||
      !isNonEmptyString(record.coordinateVerifiedAt) ||
      !isNonEmptyString(record.coordinateSource)
    ) {
      issues.push('A place requires dated, sourced, field-verified coordinates.');
    }
    if (!isNonEmptyString(record.image)) issues.push('A place requires an image asset.');
    if (!Array.isArray(record.tags) || record.tags.length === 0) {
      issues.push('A place requires at least one tag.');
    }
  } else if (kind === 'itinerary') {
    if (record.verificationStatus !== 'field-verified' || !record.fieldVerification) {
      issues.push('An itinerary requires field verification.');
    }
    if (!Array.isArray(record.placeIds) || record.placeIds.length === 0) {
      issues.push('An itinerary requires at least one stop.');
    }
  } else if (kind === 'story') {
    if (record.isMock !== false || record.sourceStatus !== 'verified') {
      issues.push('A story must be real and source-verified before publication.');
    }
    if (
      record.consent?.status !== 'documented' ||
      !isNonEmptyString(record.consent.recordRef) ||
      !isNonEmptyString(record.consent.recordedAt) ||
      !Array.isArray(record.consent.scope) ||
      record.consent.scope.length === 0
    ) {
      issues.push('A story requires documented consent before publication.');
    }
  } else if (kind === 'source') {
    if (!hasAllTranslations(record.title)) {
      issues.push('A source requires a title.');
    }
    if (!hasAllTranslations(record.citation)) {
      issues.push('A source requires a citation.');
    }
    if (
      (!isNonEmptyString(record.creator) && !isNonEmptyString(record.publisher))
    ) {
      issues.push('A source requires a creator or publisher.');
    }
    if (
      !Array.isArray(record.supports) ||
      record.supports.some(
        (support) =>
          !Array.isArray(support.claims) ||
          support.claims.length === 0 ||
          support.claims.some((claim) => !isNonEmptyString(claim)),
      )
    ) {
      issues.push('A source requires at least one non-empty supported claim.');
    }
  } else if (kind === 'event') {
    if (
      record.sourceStatus !== 'verified' ||
      !record.sourceIds?.length ||
      !isNonEmptyString(record.dateLabel)
    ) {
      issues.push('An event requires verified claims and at least one source.');
    }
  }
  return issues;
}

function readPagination(request) {
  const limit = parseInteger(request.query['limit'], 100, 1, 100);
  const offset = parseInteger(request.query['offset'], 0, 0, 100_000);
  return { limit, offset };
}

function parseInteger(value, defaultValue, minimum, maximum) {
  if (value === undefined) return defaultValue;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new RepositoryError(400, 'Invalid request', `Pagination values must be between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function readIfMatch(request) {
  const header = request.get('if-match');
  const version = header?.match(/^"(\d+)"$/)?.[1];
  return version === undefined ? undefined : Number(version);
}

function kindForResource(resource) {
  const kind = RESOURCE_KINDS[resource];
  if (!kind) throw new RepositoryError(404, 'Not found', 'The content resource does not exist.');
  return kind;
}

function assertResourceKind(resource, record) {
  if (kindForResource(resource) !== (record[ENTITY_KIND] ?? record.kind)) {
    throw new RepositoryError(404, 'Not found', 'The content does not exist in this resource.');
  }
}

function isEditorialStatus(value) {
  return ['draft', 'review', 'approved', 'published', 'archived'].includes(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasAllTranslations(value) {
  return (
    value &&
    typeof value === 'object' &&
    ['it', 'en', 'fr'].every((language) => isNonEmptyString(value[language]))
  );
}

function getHttpErrorStatus(error) {
  if (error instanceof UploadValidationError) return 422;
  if (error instanceof UploadConflictError) return 409;
  if (error?.type === 'entity.parse.failed') return 400;
  if (error?.type === 'entity.too.large') return 413;
  return Number.isInteger(error?.status) && error.status >= 400 && error.status < 600
    ? error.status
    : 500;
}

function readAssetMetadata(value, required) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RepositoryError(400, 'Invalid request', 'Asset metadata must be an object.');
  }
  const result = {};
  for (const field of ['author', 'source', 'license', 'attribution']) {
    const entry = value[field];
    if (entry === undefined && !required) continue;
    if (typeof entry !== 'string' || entry.trim().length === 0 || entry.length > 2000) {
      throw new RepositoryError(422, 'Invalid asset metadata', `${field} must be a non-empty string up to 2000 characters.`);
    }
    result[field] = entry.trim();
  }
  return result;
}

function readEditorialUser(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RepositoryError(400, 'Invalid request', 'Editorial user data must be an object.');
  }
  const { email, displayName, role, active = true } = value;
  if (
    typeof email !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 320 ||
    typeof displayName !== 'string' ||
    displayName.trim().length === 0 ||
    displayName.length > 200 ||
    !['editor', 'reviewer', 'publisher', 'admin'].includes(role) ||
    typeof active !== 'boolean'
  ) {
    throw new RepositoryError(422, 'Invalid editorial user', 'Email, display name, role, or active flag is invalid.');
  }
  return { email: email.trim(), displayName: displayName.trim(), role, active };
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
