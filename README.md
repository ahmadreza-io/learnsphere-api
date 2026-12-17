# LearnSphere API

A modular e-learning REST API built with **TypeScript, Node.js, Express 5, PostgreSQL, and Drizzle ORM**.

LearnSphere provides the backend foundation for an e-learning platform where instructors can create and manage courses, students can enroll and track their learning progress, and enrolled students can submit course reviews.

The project focuses on backend engineering fundamentals: modular architecture, relational database design, authentication, authorization, business-rule enforcement, and integration testing.

**Repository:** [github.com/ahmadreza-io/learnsphere-api](https://github.com/ahmadreza-io/learnsphere-api)

---

## Features

### Authentication and authorization

- User registration and login.
- Password hashing with bcrypt.
- JWT-based access authentication using `jose`.
- Short-lived access tokens.
- Opaque refresh tokens with SHA-256 hashed database storage.
- Refresh-token rotation and reuse detection.
- HTTP-only refresh-token cookies.
- Database-backed session management.
- Role-based access control for students, instructors, and administrators.
- Admin-only promotion of students to instructors.
- Rate limiting for registration, login, and refresh-token requests.
- Current-session logout.
- Logout from all devices by revoking all active sessions belonging to the authenticated user.

### Course management

- Instructor-owned course creation and management.
- Course publishing and archiving.
- Course status validation.
- Public retrieval of published courses.
- Course search and pagination.
- Ownership and role-based authorization.

### Course content management

- Create, update, delete, and retrieve course sections.
- Reorder course sections.
- Create, update, delete, and retrieve lessons.
- Nested course, section, and lesson resources.
- Ownership and resource relationship validation.

### Enrollment and learning progress

- Student enrollment in published courses.
- Retrieval of a student's enrollments.
- Lesson completion tracking.
- Idempotent lesson completion.
- Course-level learning progress summaries.

### Course reviews

- Students can review courses they are enrolled in.
- Duplicate reviews are prevented.
- Course owners cannot review their own courses.
- Public course review retrieval with pagination.

### API infrastructure

- Centralized error handling.
- Consistent API response structure.
- Request validation with Zod.
- Environment-variable validation.
- Security headers with Helmet.
- CORS configuration for approved frontend origins, with credential support.
- Structured HTTP logging with Pino, including redaction of sensitive request headers.
- JSON request-body size limits.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| TypeScript | Static typing |
| Node.js | JavaScript runtime |
| Express 5 | HTTP framework |
| PostgreSQL | Relational database |
| Drizzle ORM | Database access and schema management |
| Zod | Request and environment validation |
| jose | JWT creation and verification |
| bcrypt | Password hashing |
| Vitest | Test runner |
| Supertest | HTTP integration testing |
| Helmet | HTTP security headers |
| cors | Cross-origin resource sharing configuration |
| express-rate-limit | HTTP request rate limiting |
| Pino | Structured application logging |

---

## Architecture

LearnSphere follows a modular backend architecture with clear separation of responsibilities.

Each feature is organized around its own module. HTTP handling, business logic, validation, and database operations are separated to keep the codebase maintainable as the application grows.

```text
src/
├── config/
│   ├── env.ts
│   └── database-url.schema.ts
│
├── modules/
│   ├── auth/
│   ├── admin/
│   ├── courses/
│   ├── sections/
│   ├── lessons/
│   ├── enrollments/
│   ├── progress/
│   └── reviews/
│
├── shared/
│   ├── db/
│   │   └── schema/
│   ├── errors/
│   ├── middleware/
│   └── types/
│
├── app.ts
└── server.ts

drizzle/
└── migrations/

tests/
├── integration/
└── setup.ts
```

### Request lifecycle

A typical request follows this flow:

```text
HTTP Request
     |
     v
Express Router
     |
     v
Authentication / Authorization
     |
     v
Validation
     |
     v
Controller
     |
     v
Service Layer
     |
     v
Drizzle ORM
     |
     v
PostgreSQL
     |
     v
API Response
```

Controllers handle HTTP concerns, while services contain business logic and database operations.

Shared middleware and error classes provide consistent behavior across modules.

---

## Database Design

PostgreSQL is used as the primary relational database.

The schema is designed around explicit relationships and database-level integrity constraints.

Core entities include:

- Users
- Courses
- Sections
- Lessons
- Enrollments
- Lesson progress
- Reviews
- Sessions
- Refresh tokens

Database design considerations include:

- UUID-based primary keys.
- Foreign-key relationships.
- Unique constraints and indexes.
- Check constraints for valid data states.
- Referential integrity.
- Transactional operations where multiple database changes must succeed together.
- Indexes for frequently queried relationships and fields.

Drizzle ORM is used for schema definitions, typed database queries, and migrations.

---

## Authentication Design

LearnSphere uses a two-token authentication model.

### Access token

- JWT signed using `jose`.
- HS256 signing algorithm.
- 15-minute default lifetime.
- Contains the authenticated user's identifier and role.
- Sent through the `Authorization: Bearer` header.

### Refresh token

- Cryptographically random opaque token.
- Generated using Node.js cryptographic utilities.
- Stored in the browser as an HTTP-only cookie.
- Only its SHA-256 hash is stored in PostgreSQL.
- Rotated when a refresh request succeeds.

### Session management

Refresh tokens are associated with database sessions.

The session model supports expiration, revocation, and refresh-token reuse detection.

The current session lifetime is 15 days.

Two logout operations are available:

- **Current-session logout:** revokes the session associated with the supplied refresh-token cookie.
- **Logout from all devices:** requires an authenticated access token and revokes all active sessions belonging to that user.

This separates short-lived API authentication from longer-lived browser sessions.

---

## API Endpoints

All endpoints use the `/api/v1` prefix.

### Authentication

| Method | Endpoint | Description | Access |
|---|---|---|---|
| POST | `/auth/register` | Register a user | Public |
| POST | `/auth/login` | Authenticate a user | Public |
| GET | `/auth/me` | Retrieve the authenticated user | Authenticated |
| POST | `/auth/refresh` | Refresh the access token | Refresh cookie |
| POST | `/auth/logout` | Revoke the current session | Refresh cookie |
| POST | `/auth/logout-all` | Revoke all active sessions belonging to the authenticated user | Authenticated |

### Courses

| Method | Endpoint | Description | Access |
|---|---|---|---|
| GET | `/courses` | Retrieve published courses | Public |
| GET | `/courses/:courseId` | Retrieve a published course | Public |
| POST | `/courses` | Create a course | Instructor |
| PATCH | `/courses/:courseId` | Update a course | Instructor |
| PATCH | `/courses/:courseId/publish` | Publish a course | Instructor |
| PATCH | `/courses/:courseId/archive` | Archive a course | Instructor |

### Administration

| Method | Endpoint | Description | Access |
|---|---|---|---|
| PATCH | `/admin/users/:userId/role` | Promote a student to instructor | Admin |

### Sections

| Method | Endpoint | Description | Access |
|---|---|---|---|
| GET | `/courses/:courseId/sections` | Retrieve course sections | Public |
| POST | `/courses/:courseId/sections` | Create a section | Instructor |
| PATCH | `/courses/:courseId/sections/:sectionId` | Update a section | Instructor |
| DELETE | `/courses/:courseId/sections/:sectionId` | Delete a section | Instructor |
| PATCH | `/courses/:courseId/sections/reorder` | Reorder sections | Instructor |

### Lessons

| Method | Endpoint | Description | Access |
|---|---|---|---|
| GET | `/courses/:courseId/sections/:sectionId/lessons` | Retrieve section lessons | Student / Instructor |
| POST | `/courses/:courseId/sections/:sectionId/lessons` | Create a lesson | Instructor |
| PATCH | `/courses/:courseId/sections/:sectionId/lessons/:lessonId` | Update a lesson | Instructor |
| DELETE | `/courses/:courseId/sections/:sectionId/lessons/:lessonId` | Delete a lesson | Instructor |

### Enrollments

| Method | Endpoint | Description | Access |
|---|---|---|---|
| POST | `/courses/:courseId/enrollments` | Enroll in a course | Student |
| GET | `/enrollments/me` | Retrieve personal enrollments | Student |

### Learning progress

| Method | Endpoint | Description | Access |
|---|---|---|---|
| POST | `/courses/:courseId/lessons/:lessonId/progress` | Complete a lesson | Student |
| GET | `/courses/:courseId/progress/me` | Retrieve personal course progress | Student |

### Reviews

| Method | Endpoint | Description | Access |
|---|---|---|---|
| GET | `/courses/:courseId/reviews` | Retrieve course reviews | Public |
| POST | `/courses/:courseId/reviews` | Submit a course review | Student |

**Authorization note:** Authenticated endpoints also enforce resource ownership and business rules where applicable. The access column describes the general role requirement, not every authorization condition.

---

## Getting Started

### Prerequisites

- Node.js
- npm
- PostgreSQL

### 1. Clone the repository

```bash
git clone https://github.com/ahmadreza-io/learnsphere-api.git
cd learnsphere-api
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file in the project root using `.env.example` as a reference.

```env
NODE_ENV=development
PORT=3000

DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/learnsphere_api

ACCESS_TOKEN_SECRET=YOUR_RANDOM_SECRET_AT_LEAST_32_CHARACTERS
ACCESS_TOKEN_EXPIRES_IN=15m

CORS_ORIGIN=http://localhost:5173
```

Generate a cryptographically random access-token secret:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Never commit your actual `.env` file or production secrets.

### 4. Create the database

Create a PostgreSQL database named:

```text
learnsphere_api
```

Configure `DATABASE_URL` with the appropriate connection credentials.

### 5. Run database migrations

```bash
npm run db:migrate
```

### 6. Start the development server

```bash
npm run dev
```

The API will be available at:

```text
http://localhost:3000
```

API routes use the `/api/v1` prefix.

---

## Testing

The project uses Vitest and Supertest for HTTP-level integration testing against PostgreSQL.

Integration tests use a dedicated database named:

```text
learnsphere_test
```

The test setup explicitly checks the database name to prevent accidentally running integration tests against the development database.

Create the test database and configure `DATABASE_URL` to point to it before running the test suite. Apply the migrations to that database as well.

Run the tests:

```bash
npm run test:run
```

Run TypeScript type checking:

```bash
npm run typecheck
```

The integration tests focus on important application behavior, including:

- Authentication and authorization.
- Request validation.
- Database constraints and relationships.
- Course ownership and publishing rules.
- Enrollment requirements.
- Lesson completion and progress calculations.
- Review restrictions.
- Admin-only student-to-instructor promotion.
- Authentication rate limits and CORS behavior.
- Session revocation and refresh-token behavior, including logout from all devices.

Test data is cleaned up between test cases while respecting foreign-key dependencies.

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server with automatic reload |
| `npm run typecheck` | Run TypeScript type checking |
| `npm run db:generate` | Generate Drizzle migrations |
| `npm run db:migrate` | Apply database migrations |
| `npm test` | Run Vitest in watch mode |
| `npm run test:run` | Run the complete test suite once |

---

## Engineering Decisions

Some of the main engineering considerations behind LearnSphere include:

- **Modular architecture:** feature-based organization with separated HTTP and business-logic responsibilities.
- **Database integrity:** relational constraints are used to protect important business rules.
- **Role-based authorization:** access is restricted according to user roles and resource ownership; administrative role changes are restricted to admins.
- **Authentication rate limiting:** registration, login, and refresh endpoints have request limits to reduce abuse.
- **Token security:** refresh tokens are opaque random values, with only their hashes stored in the database.
- **Session lifecycle:** refresh-token rotation and session revocation provide control over long-lived authentication.
- **Idempotency:** operations such as lesson completion are designed to handle repeated requests safely.
- **Integration testing:** important business rules are verified through real HTTP requests and PostgreSQL interactions.
- **Centralized error handling:** application errors are mapped to consistent HTTP responses.

---

## Project Status

LearnSphere is a backend portfolio project with its core e-learning API functionality implemented, including authentication and session management, course and content management, enrollments, learning progress, reviews, and admin-controlled instructor promotion.

The current focus is completing the remaining small feature work, finishing a focused security review, and running the final project-wide verification.

The following improvements are intentionally deferred to later learning milestones:

- OpenAPI / Swagger API documentation.
- A GitHub Actions CI pipeline.
- Docker containerization and deployment, after gaining practical experience with Docker.

The project is intended to demonstrate practical backend engineering skills through a realistic application domain and maintainable implementation—not to claim production readiness.