import { createPool } from './db.mjs';

if (!process.argv.includes('--confirm')) {
  console.error('Refusing to bootstrap an administrator without --confirm.');
  process.exitCode = 1;
} else {
  const { BOOTSTRAP_ADMIN_SUBJECT: subject, BOOTSTRAP_ADMIN_EMAIL: email, BOOTSTRAP_ADMIN_NAME: displayName } =
    process.env;
  if (!subject || !email || !displayName) {
    console.error('BOOTSTRAP_ADMIN_SUBJECT, BOOTSTRAP_ADMIN_EMAIL, and BOOTSTRAP_ADMIN_NAME are required.');
    process.exitCode = 1;
  } else {
    const pool = createPool();
    try {
      const result = await pool.query(
        `INSERT INTO editorial_users (subject, email, display_name, role)
         VALUES ($1, $2, $3, 'admin')
         ON CONFLICT (subject) DO NOTHING
         RETURNING subject`,
        [subject, email, displayName],
      );
      if (result.rowCount !== 1) {
        throw new Error('The subject already exists; use an existing administrator to change its role.');
      }
      console.log(`Administrator access assigned to OIDC subject ${subject}.`);
    } catch (error) {
      console.error('Administrator bootstrap failed.', error);
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  }
}
