import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

const ALLOWED_ALGORITHMS = ['ES256', 'RS256'];
const INVALID_TOKEN_ERRORS = [
  errors.JWTClaimValidationFailed,
  errors.JWTExpired,
  errors.JWTInvalid,
  errors.JOSEAlgNotAllowed,
  errors.JWSSignatureVerificationFailed,
  errors.JWSInvalid,
  errors.JWKSNoMatchingKey,
];

export function createOidcAuthentication({ issuer, audience, jwksUrl, findActiveUser }) {
  if (!issuer || !audience || !jwksUrl) {
    throw new Error('OIDC_ISSUER, OIDC_AUDIENCE, and OIDC_JWKS_URL are required.');
  }

  const jwks = createRemoteJWKSet(new URL(jwksUrl));
  return async function authenticateEditorialUser(request, response, next) {
    const authorization = request.get('authorization') ?? '';
    const token = authorization.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) return sendUnauthorized(response);

    let subject;
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer,
        audience,
        algorithms: ALLOWED_ALGORITHMS,
      });
      if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
        return sendUnauthorized(response);
      }
      subject = payload.sub;
    } catch (error) {
      if (INVALID_TOKEN_ERRORS.some((ErrorType) => error instanceof ErrorType)) {
        return sendUnauthorized(response);
      }
      return next(error);
    }

    try {
      const user = await findActiveUser(subject);
      if (!user) {
        return response.status(403).type('application/problem+json').json({
          title: 'Forbidden',
          status: 403,
          detail: 'No active editorial role is assigned to this account.',
        });
      }
      request.auth = { subject, role: user.role };
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function requireRoles(...roles) {
  return (request, response, next) => {
    if (!request.auth || !roles.includes(request.auth.role)) {
      return response.status(403).type('application/problem+json').json({
        title: 'Forbidden',
        status: 403,
        detail: 'The current role is not permitted to perform this action.',
      });
    }
    return next();
  };
}

function sendUnauthorized(response) {
  response.set('WWW-Authenticate', 'Bearer');
  return response.status(401).type('application/problem+json').json({
    title: 'Unauthorized',
    status: 401,
    detail: 'A valid OIDC bearer token is required.',
  });
}
