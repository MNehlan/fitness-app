# Deployment setup

## PostgreSQL

Create a new, empty database and apply the schema to that database only:

```sh
createdb fitness_app
psql "postgres://USER:PASSWORD@localhost:5432/fitness_app" -v ON_ERROR_STOP=1 -f server/src/migrations/001_init.sql
```

Use the database provider's equivalent commands when PostgreSQL is hosted. `001_init.sql` creates tables inside a transaction and does not drop or recreate a database. **Never use `server/src/migrations/000_setup_db.sql` for deployment; it drops and recreates `fitness_app`.**

## System content

No system-content seed data or seed command is present in this repository. The schema creates empty tables, so public exercises, workouts, and plans will not appear automatically. Do not add invented records. The smallest safe approach is to obtain the approved system content and load it with a reviewed, repeatable seed script that inserts only system-owned rows (`user_id IS NULL`) into the fresh database. Until that data is supplied and loaded, the public catalogs will be empty.

## Environment variables

Configure these values in the backend runtime:

- `DATABASE_URL`: connection string for the application database.
- `JWT_SECRET`: secret of at least 32 characters.
- `CLIENT_URL`: exact frontend origin allowed by CORS.
- `NODE_ENV`: `production` for the production runtime.
- `PORT`: optional; defaults to `5000`.
- `DEMO_USER_EMAIL`: optional server-only email for the demo account. Configure a reserved address that is not used by a real user.

Set `VITE_API_BASE_URL` at frontend build time to the backend API base URL, including `/api`. The checked-in example is for local development (`http://localhost:5000/api`); replace it for deployment without committing credentials or environment-specific secrets. The frontend uses credentialed requests, so configure the backend CORS origin and cookie behavior for the actual frontend and API origins.

For backend tests only, configure `NODE_ENV=test` and `TEST_DATABASE_URL` targeting the dedicated `fitness_app_test` database. Do not point tests at the application or development database.

## Build and start

Run each application from its directory:

```sh
cd server
npm ci
npm run build
npm start
```

```sh
cd client
npm ci
npm run build
```

Serve the generated frontend `dist` directory with a static web server configured to route application paths back to `index.html`. Run the backend with the configured environment and expose its API at the URL used for the frontend build. No hosting provider, deployment URL, or frontend production serving command is specified in this repository.

## Demo account

Set `DEMO_USER_EMAIL` in the backend runtime to a reserved address. Registration rejects that address. There is no migration or separate provisioning command. On the first `POST /api/auth/demo-login`, the backend creates that user inside a transaction with a cryptographically random password and bcrypt hash; later requests reuse the database record. Concurrent first-time requests are resolved through the existing unique email constraint. The configured address must not belong to a real account, because an existing record is returned and receives the demo session.

Demo login uses the existing two-day JWT and HttpOnly cookie. Demo users have normal application permissions, so their shared data is editable and concurrent visitors can see or change one another's work. No automatic reset or deletion runs. Do not add showcase data unless it has been approved, and plan any manual cleanup as a separate scoped operation.

The public endpoint allows 10 attempts per IP address per 15-minute window using an in-memory limiter. Express's default socket-derived IP is used; forwarded headers are not trusted. This suits a single backend process. Multiple processes or replicas have separate counters, so use a shared rate-limit store and configure trusted proxy behavior before scaling the endpoint across replicas.
