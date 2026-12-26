# Install This Attendance System for Your College

This app is a **single-college** installation. Each college runs its own isolated copy with its own MongoDB database, branding (college name, short code, city, logo), and rules.

## 1. Quick Start with Docker Compose
1. Clone or extract this project folder.
2. Copy the environment example files:
   ```bash
   cp server/.env.example server/.env
   cp client/.env.example client/.env
   ```
3. Set strong secrets inside `server/.env`:
   - `JWT_SECRET` — random string (32+ characters in production)
   - `ADMIN_SECRET` — random bootstrap secret
   - `SETUP_TOKEN` — one-time secret required to complete the first-run Setup screen
   - `MONGO_URI` — MongoDB connection string (or use the included Docker `mongo` service)
   - `CLIENT_URL` — allowed browser origin (e.g. `http://localhost:8080` or your domain)
4. Start all services with one command:
   ```bash
   JWT_SECRET="your_32_plus_char_secret" \
   ADMIN_SECRET="your_admin_secret" \
   docker compose up --build -d
   ```
5. Open `http://localhost:8080` in your browser.

## 2. First-Run Setup Screen
When the database has **no College record yet**, the app automatically redirects to `/setup`.
1. Enter your **`SETUP_TOKEN`** (from `server/.env`).
2. Enter your **College Full Name**, **Short Code**, **City**, and optional **Logo URL**.
3. Create your **first College Admin** (name, email, password).
4. Click **Complete Setup**.
   - The `/setup` API is now **permanently disabled (`404`)** and an `AuditLog` entry (`setup.complete`) is recorded.
   - Sign in at `/login` with the first College Admin account.

## 3. Initial Configuration (College Admin)
1. Go to **Settings → College Profile & Attendance Rules**:
   - Configure college name, short code, city, logo URL, minimum attendance %, edit window (days), and periods per day.
2. Go to **Settings → Create Admin / HOD / Teacher**:
   - Create additional College Admins, Department HODs (e.g. `CSE`, `ECE`), and Teachers.
3. Go to **Students → Upload Excel**:
   - Download the template, fill student rows (`name, email, rollNo, branch, batch, semester`), preview errors/duplicates, and import.
4. Go to **Subjects** and **Timetable** to add subjects, assign teachers, and set daily periods.

## 4. Backups & Restore (MongoDB)
- **Backup:**
  ```bash
  mongodump --uri="$MONGO_URI" --archive=backup-$(date +%F).gz --gzip
  ```
- **Restore:**
  ```bash
  mongorestore --uri="$MONGO_URI" --archive=backup-YYYY-MM-DD.gz --gzip --drop
  ```
- After restoring, check `GET /ready` (`database: "up"`) and call `POST /api/v1/attendance/reconcile` with `{ "autoFix": false }` to confirm zero mismatches.

## 5. Reset a Locked-Out College Admin Password (CLI Only)
Password reset for College Admins is intentionally **not** exposed over HTTP for emergencies. Run on the server:
```bash
cd server
npm run admin:reset-password -- --email admin@yourcollege.edu
```
Active refresh tokens for that admin are revoked immediately and an `AuditLog` entry (`admin.password_reset_cli`) is recorded.

## Roadmap Note
University-wide multi-college mode (a single central platform serving multiple colleges with a Super Admin) is a possible future feature and is **NOT implemented** in this version. The internal `collegeId` data-layer scoping is retained cleanly to keep future expansion straightforward.
