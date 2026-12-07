# Fitness Application

Fitness Application is a web app for people who want to build and organize strength-training routines. Users can maintain an exercise library, assemble workouts from exercises and sets, arrange workouts into multi-day plans, and manage the workout assigned to each day. Unassigned plan days are rest days.

The main workflow is to create or select exercises, build workouts with ordered exercises and set targets, then create a plan and schedule workouts across its days. Authentication gives each user a private workspace while anonymous visitors can browse public/system content when it has been populated.

## Live demo

- Frontend: [https://fitness-app-1f0l.onrender.com](https://fitness-app-1f0l.onrender.com)
- Backend: [https://fitness-api-qd78.onrender.com](https://fitness-api-qd78.onrender.com)
- API base URL: `https://fitness-api-qd78.onrender.com/api`

## Screenshots

### Home Page

![Home](docs/screenshots/home.png)

### Login & Register

![Login](docs/screenshots/login.png)![Register](docs/screenshots/register.png)

### Exercise library

![Exercise library](docs/screenshots/exercises.png)

### Workout listing

![Workout listing](docs/screenshots/workouts.png)

### Workout builder

![Workout creation or editing interface](docs/screenshots/workout-builder.png)

### Workout details

![Workout details](docs/screenshots/workout-details.png)

### Plans listing

![Plans listing](docs/screenshots/plans.png)

### Plan details and schedule

![Plan details and schedule](docs/screenshots/plan-details.png)

## Features

- Register, log in, check the current session, and log out.
- Browse public/system exercises, workouts, and plans without an account. Authenticated users also see their own content.
- Create, edit, and delete owned exercises.
- Create and edit workouts, configure exercise sets, reorder or remove exercises, and delete owned workouts.
- Schedule workouts in a plan, change a scheduled workout's day, replace a day's workout, and remove a scheduled workout. Unscheduled days are represented as rest days.
- Create, edit, delete, and copy plans. Copying a plan also creates user-owned copies of its scheduled workouts so later edits are isolated from the source plan.
- Edit a workout from a plan day by replacing the plan's associated workout with a user-owned copy. This keeps edits scoped to that plan and does not alter a workout that may be shared with other plans.
- Enforce ownership for write operations on the backend. Public/system rows are represented by a `NULL` owner; users can read those rows but cannot edit or delete them.

## Technology stack

### Frontend

- React 19, TypeScript 6, Vite 8
- React Router 7
- Axios for API requests, with credentialed cookie requests
- Tailwind CSS 4
- Vitest 5, jsdom, and React Testing Library

### Backend

- Node.js with Express 5 and TypeScript 7
- PostgreSQL driver: `pg`
- Zod 4 for request and environment validation
- `jsonwebtoken` and `bcrypt` for session token and password handling
- Vitest 5 and Supertest for integration tests

### Database and testing

- PostgreSQL with a relational schema defined in `server/src/migrations/001_init.sql`
- Dedicated `fitness_app_test` database for backend integration tests
- npm lockfiles are checked in separately under `client/` and `server/`

## Architecture

The React single-page application sends JSON API requests to the Express service. The service validates inputs, applies ownership and visibility rules, and queries PostgreSQL. Authentication uses a signed JWT in an HttpOnly cookie; the browser sends the cookie with API requests. Public/system records have no user owner, and authenticated queries combine those records with the current user's records.

```mermaid
flowchart LR
    Browser[React + TypeScript frontend]
    API[Express + TypeScript API]
    DB[(PostgreSQL)]
    Browser <-->|JSON API, credentialed requests| API
    API <-->|Parameterized SQL| DB
    API -.->|JWT in HttpOnly cookie| Browser
```

## Engineering decisions

- **Authorization lives on the server.** Protected routes require authentication, while service queries scope writes to the authenticated user's ID. Public/system rows are readable but not editable by regular users. This prevents client-side state from being treated as an authorization boundary.
- **SQL values are parameterized.** Database queries pass user-provided values separately from SQL text, reducing injection risk and making data flow explicit.
- **Zod validates request bodies, parameters, and environment configuration.** Invalid or incomplete data is rejected at the API boundary, and required runtime configuration fails early rather than surfacing as an obscure database or authentication error.
- **Multi-step changes use database transactions.** Creating workouts and copying plans involve several related records; transactions keep those writes together so partial copies or incomplete workouts are not committed.
- **Workout replacement is atomic.** Replacing a workout locks the owned workout row, validates its exercises, updates its details, and rebuilds its exercise/set associations in one transaction. Failure rolls the operation back instead of leaving a partially replaced workout.
- **Plan copies own their scheduled workouts.** Copying a plan clones its schedule and workout structures and records source relationships. Editing a plan-day workout creates or uses an owned copy, isolating changes from workouts used elsewhere.
- **Constraints and row locks protect shared invariants.** The schema enforces valid difficulty, positive positions and set values, bounded plan lengths, and unique workout/day positions. Row locks serialize sensitive edits to parent workouts, plan schedules, and set collections.
- **Frontend API errors are presented consistently.** Shared helpers extract server messages and field errors, provide a connection message when the API cannot be reached, and avoid exposing server error details for 5xx responses. Auth state is held in a React context and checked against the server on app startup.

## Database overview

The schema centers on users, exercises, workouts, and plans. `workout_exercises` joins workouts to exercises with an explicit position; `workout_sets` stores the reps and optional weight for each joined exercise. `plan_workouts` assigns a workout to a numbered day in a plan. A plan day without an assignment is a rest day. Exercises, workouts, and plans can have a `NULL` `user_id` for public/system content, while `source_*_id` fields link user copies to their source records.

```mermaid
erDiagram
    USERS ||--o{ EXERCISES : owns
    USERS ||--o{ WORKOUTS : owns
    USERS ||--o{ PLANS : owns
    WORKOUTS ||--|{ WORKOUT_EXERCISES : contains
    EXERCISES ||--o{ WORKOUT_EXERCISES : used_by
    WORKOUT_EXERCISES ||--|{ WORKOUT_SETS : configures
    PLANS ||--o{ PLAN_WORKOUTS : schedules
    WORKOUTS ||--o{ PLAN_WORKOUTS : assigned_to
```

## Local setup

### Prerequisites

- Node.js and npm
- PostgreSQL and its command-line tools (`createdb` and `psql`)

### Install and configure

Clone the repository and install each app's dependencies:

```sh
git clone <repository-url>
cd fitness-app
cd server && npm ci
cd ../client && npm ci
cd ..
```

Create a fresh local database and apply the transactional initial schema. Run this only against a new, empty development database:

```sh
createdb fitness_app
psql "postgres://USER:PASSWORD@localhost:5432/fitness_app" -v ON_ERROR_STOP=1 -f server/src/migrations/001_init.sql
```

Configure the backend environment in `server/.env`:

```dotenv
DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/fitness_app
JWT_SECRET=replace-with-a-random-secret-at-least-32-characters-long
CLIENT_URL=http://localhost:5173
NODE_ENV=development
PORT=5000
```

The checked-in `client/.env.example` contains the local API URL. Copy it to `client/.env` if your Vite setup does not already load the example file:

```sh
cp client/.env.example client/.env
```

**System content:** The deployed database contains seeded system exercises, workouts, and plans. A fresh local database receives only the schema and does not populate that content automatically. To add the repository's system content locally, apply the SQL seed files in order after `001_init.sql`:

```sh
psql "postgres://USER:PASSWORD@localhost:5432/fitness_app" -v ON_ERROR_STOP=1 -f server/src/migrations/seeds/001_system_exercises.sql
psql "postgres://USER:PASSWORD@localhost:5432/fitness_app" -v ON_ERROR_STOP=1 -f server/src/migrations/seeds/002_system_workouts.sql
psql "postgres://USER:PASSWORD@localhost:5432/fitness_app" -v ON_ERROR_STOP=1 -f server/src/migrations/seeds/003_system_plans.sql
```

### Start the apps

Start the API in one terminal:

```sh
cd server
npm run dev
```

Start the frontend in another terminal:

```sh
cd client
npm run dev
```

Vite prints the local frontend address (normally `http://localhost:5173`). The backend defaults to port `5000` and the API base URL defaults to `http://localhost:5000/api`.

## Testing

Frontend component and page tests use Vitest, jsdom, and React Testing Library:

```sh
cd client
npm test -- --run
```

Backend integration tests use Vitest and Supertest and require a dedicated PostgreSQL database named `fitness_app_test`. Follow the setup and environment instructions in [server/tests/README.md](server/tests/README.md); the existing preflight verifies `NODE_ENV=test` and checks the connected database name before Vitest starts.

```sh
cd server
npm test
```

The root database schema can be applied to a newly created test database with `server/src/migrations/001_init.sql`. Never run `server/src/migrations/000_setup_db.sql`; it drops and recreates a database.

## Deployment

The V1 application is deployed and production verification has been completed. See [DEPLOYMENT.md](DEPLOYMENT.md) for deployment configuration, environment variables, database setup, and build guidance.

## Project status

The V1 application is deployed with an implemented React frontend, Express API, PostgreSQL database, and frontend/backend test suites for the documented workflows. Production verification has been completed, and the production database includes seeded system exercises, workouts, and plans. Screenshots of the main application workflows are included above.
