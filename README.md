# CodeReviewAI

A full-stack app that reviews code with Google Gemini. Paste a snippet, pick a language, and get back a list of issues (bugs, security, performance, style) with severity and line numbers, a refactored version of the code, and general suggestions. Reviews are saved to your account history.

**Stack:** React 18 + Vite, Express, MongoDB (Mongoose), Gemini API.

## Project structure

```text
backend/
  config/        MongoDB, CORS and Gemini client setup
  controllers/   Auth, review and history handlers
  middlewares/   Auth guard, rate limiting, input sanitizing, validation, errors
  models/        User and Review schemas
  routes/        /api/auth, /api/review, /api/review-history
  services/      Gemini calls and prompt, JWT, password hashing, review cache
  tests/         Integration tests (node:test)
frontend/
  src/pages/       Landing, Login, Register, Overview (/app), Dashboard (/app/review), ReviewDetail
  src/components/  landing/, app/ (dashboard), editor/, review/, history/, auth/, common/
  src/styles/      landing.css, auth.css, app.css
```

## Setup

Requires Node.js 18+ and a MongoDB database (local or Atlas).

Create `backend/.env`:

```env
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/syntactic-reviewer
JWT_SECRET=<long random string>
JWT_EXPIRES_IN=7d
FRONTEND_URL=http://localhost:5173
NODE_ENV=development
GEMINI_API_KEY=<your Gemini API key>
GEMINI_MODEL=gemini-2.5-flash
```

Start the backend:

```bash
cd backend
npm install
npm run dev
```

Start the frontend in a second terminal. Vite proxies `/api` to `http://localhost:5000`.

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

Run the backend tests with `npm test` in `backend/`.

## Routes

| Path | Page |
| --- | --- |
| `/` | Landing page |
| `/login`, `/register` | Sign in / sign up |
| `/app` | Dashboard overview (repository, stats and activity data are placeholders) |
| `/app/review` | Code review editor and history |
| `/review/:id` | A saved review |

## Security notes

- Passwords are hashed with bcrypt; the JWT is stored in an HttpOnly cookie (`SameSite=strict` in production).
- Auth and review endpoints are rate-limited.
- Submitted code is limited to 50,000 characters and stripped of control characters before it is sent to Gemini.
- The prompt tells the model to treat the submitted code as data and to flag prompt-injection attempts.
- Identical submissions are served from an in-memory LRU cache instead of calling Gemini again.

## Troubleshooting

- **`querySrv ECONNREFUSED` on startup:** Node on Windows sometimes fails MongoDB SRV lookups. `config/db.js` sets public DNS servers to work around it. If you use Atlas, also check that the cluster isn't paused and that your IP is on the access list.
- **Gemini returns 503 "high demand":** temporary overload on Google's side. Retry, or set `GEMINI_MODEL` to another model your key can use.
