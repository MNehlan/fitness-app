# Backend integration tests

Create the dedicated database once, outside ordinary test runs:

```sh
createdb fitness_app_test
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f src/migrations/001_init.sql
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f src/migrations/002_update_source_foreign_keys.sql
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f src/migrations/003_add_indexes_and_fk_rules.sql
```

Never run `000_setup_db.sql`; it drops and recreates a database. Configure `TEST_DATABASE_URL`, `NODE_ENV=test`, `JWT_SECRET` (at least 32 characters), and `CLIENT_URL` in the local environment. The test command checks the connected database name before Vitest starts. Tests do not create, drop, recreate, or truncate databases; registered users are removed by unique email, with owned records cascading on delete.

Run with `npm test`.
