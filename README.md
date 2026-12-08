# Home Inventory

Node.js + Express API, vanilla JS front end (installable web app), PostgreSQL on Neon, photos on Cloudinary.

## 1. Cloud services (free plans)
- **Neon**: create a project, copy the connection string into `DATABASE_URL`. The table is created automatically on start (`schema.sql`).
- **Cloudinary**: create an account, copy the "API environment variable" into `CLOUDINARY_URL`.

## 2. Run locally
```bash
cp .env.example .env   # fill in the values
npm install
npm start              # http://localhost:3000
```

## 3. Deploy (Render free web service)
New > Web Service > connect your repo. Build: `npm install`. Start: `npm start`.
Add `DATABASE_URL`, `CLOUDINARY_URL` and `APP_PASSWORD` as environment variables.
Free services sleep when idle, so the first load after a pause can be slow.

## 4. Install on your devices
- **Android**: open the site in Chrome > menu > Install app.
- **Windows**: open in Edge or Chrome > install icon in the address bar.

## API
`GET /api/items?q=&room=` · `GET /api/meta` · `POST /api/items` · `PUT /api/items/:id` · `DELETE /api/items/:id`
(multipart form; `image` file, `remove_image=true` to clear the photo). Send the `x-app-password` header when `APP_PASSWORD` is set.
