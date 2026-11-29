import pg from 'pg';

export function createPool(environment = process.env) {
  const connectionString = environment['DATABASE_URL'];
  if (!connectionString) throw new Error('DATABASE_URL is required.');

  return new pg.Pool({
    connectionString,
    max: Number(environment['PGPOOL_MAX'] ?? 10),
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    ssl: environment['PGSSLMODE'] === 'require' ? { rejectUnauthorized: true } : undefined,
  });
}
