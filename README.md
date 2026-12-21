# Zenitsu CLI

An AI assistant for the terminal, built with Gemini and LangChain. It can chat, search the web, answer questions about a local codebase, and generate small projects.

You sign in from the terminal with a one-time code and approve it in the browser.

## What it does

- **Chat:** conversations are saved to a local SQLite database.
- **Tool calling:** choose Google Search and code execution, or codebase search. Gemini 2.5 can't use both kinds in one request, so codebase search runs on its own.
- **Codebase search:** splits the files in the current folder into chunks, embeds them with Gemini, and ranks them by cosine similarity in memory. It skips `.env` files, keys, credentials and dependency folders. Matching chunks are sent to Gemini to answer your question.
- **Agent mode:** generates a project from a description. It can only write inside the folder it creates.
- **Device sign-in:** GitHub OAuth through Better Auth. The CLI token is stored in a file only you can read.

## How it fits together

| Folder | What it is |
| --- | --- |
| `server/src/cli` | The `zenitsu` command and its chat, tool and agent modes |
| `server/src/ai` | Codebase indexing and search |
| `server/src/index.js` | Express auth server on port 3005 |
| `client` | Next.js 16 app on port 3000 for sign-in and device approval |

**Stack:** Node.js, Express 5, LangChain, Gemini, Prisma with SQLite, Better Auth, Next.js 16, React 19, Tailwind CSS 4

## Run it locally

You need Node.js 20.19 or newer, a [Gemini API key](https://aistudio.google.com/apikey) and a [GitHub OAuth app](https://github.com/settings/developers) with this callback URL: `http://localhost:3005/api/auth/callback/github`

1. Start the auth server:

   ```bash
   git clone https://github.com/suvankar11223/zenitsu-cli.git
   cd zenitsu-cli/server
   npm install
   cp .env.example .env      # add your keys
   npx prisma generate
   npx prisma db push
   npm run dev
   ```

2. In a second terminal, start the web app:

   ```bash
   cd zenitsu-cli/client
   npm install
   cp .env.example .env.local
   npm run dev
   ```

3. In a third terminal, use the CLI:

   ```bash
   cd zenitsu-cli/server
   npm run cli -- login
   npm run cli -- wakeup
   ```

Codebase search indexes the folder you run the command from. To use `zenitsu` in another project, run `npm link` in `server`, then set the values from `.env` in your shell, with a full path for `DATABASE_URL`.

## Commands

| Command | What it does |
| --- | --- |
| `login` | Sign in with a device code |
| `whoami` | Show the signed-in account |
| `wakeup` | Choose chat, tool calling or agent mode |
| `logout` | Delete the saved token |

## Tests

Run `npm test` in `server`. The tests cover search ranking, skipping and redacting secrets, which tools are sent to Gemini, and blocking file writes outside the project. They use fake AI responses, so no API key is needed.

CI also creates the SQLite database, starts the auth server, requests a device code and builds the web app.

The files in `server/prisma/migrations` were made for PostgreSQL and don't apply to SQLite. Use `npx prisma db push` until new SQLite migrations are added.
