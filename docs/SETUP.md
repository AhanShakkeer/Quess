# QUESS setup guide (for beginners)

This guide gets QUESS running on your computer, then online for free. You do not need to pay for anything.

## What you need

| Thing | Why | Cost |
| --- | --- | --- |
| [Node.js 20+](https://nodejs.org) | Runs the QUESS server and builds the website | Free |
| [Git](https://git-scm.com) | Downloads the code | Free |
| A PostgreSQL database ([Neon](https://neon.tech)) | Stores accounts, games, ratings, friends, settings | Free tier |
| A host ([Render](https://render.com)) | Puts the website on the internet | Free tier |

## Part 1: Run QUESS on your computer

1. **Install Node.js.** Download the LTS version from nodejs.org and install it. Open a terminal (Windows: "Command Prompt" or "PowerShell"; Mac: "Terminal") and type `node -v`. You should see `v20` or higher.
2. **Create a free database.**
   - Go to [neon.tech](https://neon.tech) and sign up (you can use your GitHub account).
   - Create a project named `quess`.
   - On the dashboard, click **Connect** and copy the connection string. It looks like `postgresql://user:password@ep-xxx.neon.tech/neondb?sslmode=require`.
3. **Download the code.**
   ```bash
   git clone https://github.com/AhanShakkeer/Quess.git
   cd Quess
   ```
4. **Create your settings file.** Copy `server/.env.example` to a new file called `server/.env`:
   - Mac/Linux: `cp server/.env.example server/.env`
   - Windows: `copy server\.env.example server\.env`

   Open `server/.env` in any text editor and change:
   - `DATABASE_URL` to the Neon connection string (keep the quotes)
   - `JWT_SECRET` to a long random text. Make one with: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
5. **Install everything and set up the database.**
   ```bash
   npm install
   npm run db:setup
   ```
   This creates all tables and loads 5,000+ puzzles and 3,800+ opening names.
6. **Start it.**
   ```bash
   npm run dev
   ```
   Open **http://localhost:5173**. Sign up. The first account becomes the admin (it can open the Moderation page).
7. **Test multiplayer.** Open a private/incognito window, register a second account, and click the same time control (for example 5+0) in both windows. You are now playing yourself in real time.

Stop the server with `Ctrl + C`.

### Optional: run the automatic tests

With the server running in one terminal, open a second terminal in the Quess folder and run `npm test`. It creates test players and checks accounts, matchmaking, moves, clocks, ratings, draws, rematches, invitation links, chat filtering, friends, teams, puzzles, Swiss and Arena tournaments and the explorer. Use a separate test database if you do not want test accounts in your real one.

## Part 2: Put QUESS online for free (Render + Neon)

1. Push your code to GitHub (it is already in `AhanShakkeer/Quess`).
2. Go to [render.com](https://render.com) and sign up with GitHub.
3. Click **New +** then **Blueprint**, pick the `Quess` repository. Render reads `render.yaml` and creates a web service.
   - If you prefer to set it up by hand: **New + > Web Service**, choose the repo, then
     - Build command: `npm install --include=dev && npm run build`
     - Start command: `npm start`
     - Instance type: Free
4. In the service's **Environment** tab set:
   - `DATABASE_URL` = your Neon connection string
   - `JWT_SECRET` = a long random text (the Blueprint generates one for you)
   - `NODE_ENV` = `production`
   - `ADMIN_USERNAME` = your username (optional)
5. Click **Deploy**. When it says "Live", open the `https://quess-xxxx.onrender.com` address. Tables and puzzles are created automatically on the first start.

### Good to know about free hosting

- Render's free service goes to sleep after 15 minutes without visitors; the first visit after that takes about a minute to wake up. Games in progress survive restarts because they are saved in the database.
- Neon's free database is plenty for thousands of players.
- Want your own domain like `quess.com`? Buy it from any registrar and add it under **Settings > Custom Domains** in Render.
- Other free hosts that work the same way: Koyeb, Fly.io (small free allowance), or any VPS running `npm start`.

## Changing the look

- **Logo:** put your file in `client/public/brand/`, then set `logoUrl` in `client/src/brand.ts` (for example `'/brand/logo.png'`). Replace `client/public/logo.svg` for the browser tab icon.
- **Name and tagline:** `client/src/brand.ts`.
- **Theme colours:** `client/src/styles/app.css` (look for `[data-theme='purple']` and the other themes).
- **Wallpaper theme image:** replace `client/public/wallpaper.jpg`.
- **Board presets:** `client/src/lib/themes.ts`.

After changing files, `npm run dev` reloads automatically. Commit and push to GitHub and Render redeploys.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Can't reach database server` | Check `DATABASE_URL` in `server/.env` (no spaces, keep the quotes, include `?sslmode=require` for Neon). |
| `JWT_SECRET must be set` in production | Add the `JWT_SECRET` environment variable on Render. |
| Port already in use | Another program uses port 3000 or 5173. Close it or change `PORT` in `server/.env`. |
| Logged out after deploying | Changing `JWT_SECRET` signs everyone out. Keep it the same. |
| Engine does not start | Use a modern browser (Chrome, Edge, Firefox, Safari 16+). |
