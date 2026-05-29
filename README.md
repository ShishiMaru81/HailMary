# ShushthoAI

Bangladesh-focused AI-powered healthcare equity platform.

**Stack**
- Frontend: HTML5 + CSS3 + Vanilla JS (SPA)
- Backend: Node.js (Express) on Vercel Serverless
- Database & file storage: MongoDB Atlas (Mongoose + GridFS)
- AI: Google **Gemini 2.0 Flash** API

## 1) Setup (Local)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env` from `.env.example` and fill:
   - `MONGODB_URI`
   - `JWT_SECRET`
   - `GEMINI_API_KEY`
   - (optional) email reset SMTP vars
   - (optional) Google client id for Google Sign-In
3. Start dev server:
   ```bash
   npm run dev
   ```
4. Open: http://localhost:3000

## 2) Seed starter hospitals

```bash
npm run seed
```

## 3) Admin account

There is exactly **one** admin: `admin@shushthoai.com`.

Register an account with that email (any strong password), then `/#/admin` becomes accessible.

## 4) Google Sign-In (optional)

This build uses **Google Identity Services** (client-side button → sends `id_token` to backend).

- Set `GOOGLE_CLIENT_ID` as an environment variable (backend verification).
- Put the same client id into `public/js/config.js` (`googleClientId`) so the button appears.

## 5) File uploads (MongoDB-only)

Profile photos and uploaded medical/pet images are stored in MongoDB using **GridFS** and served via:

`GET /api/files/:id`

## 6) Deployment (Vercel)

1. Import the repo into Vercel.
2. Add environment variables from `.env.example` in Vercel project settings.
3. Deploy.

> Security note: never commit real passwords/API keys. If a MongoDB URI password was shared publicly, rotate it immediately.

