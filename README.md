# ⚡ Zenitsu CLI

> **Your AI-Powered Developer Companion**
>
> *Combine the speed of the command line with the intelligence of Google Gemini.*

![License](https://img.shields.io/badge/license-ISC-blue.svg)
![Node](https://img.shields.io/badge/node-%3E%3D20-green.svg)
![Next.js](https://img.shields.io/badge/next.js-16.0-black.svg)

**Zenitsu CLI** is a cutting-edge developer tool designed to streamline your workflow. It bridges the gap between your terminal and the web, offering a unified experience powered by **LangChain** and **Google GenAI**. Whether you need to execute complex commands, search the web for documentation, or manage your local environment, Zenitsu is here to help.

---

## ✨ Key Features

*   **🧠 AI-Driven CLI**: Chat with your terminal. Ask questions, generate code, and execute shell commands using natural language.
*   **🌐 Modern Web Dashboard**: A beautiful, responsive web interface built with **Next.js 16** and **Tailwind CSS v4** to visualize your tasks and history.
*   **🔍 Smart Search**: Integrated with Google Search to fetch real-time information and documentation directly into your workflow.
*   **🔐 Secure Authentication**: Robust authentication flow using GitHub OAuth, ensuring your data and sessions are secure.
*   **🛠️ Extensible Architecture**: Built on a modular server-client architecture, making it easy to extend and customize.

---

## 🏗️ Tech Stack

### **Server (`zenitsu-cli-server`)**
*   **Runtime**: Node.js
*   **Framework**: Express.js
*   **AI/LLM**: LangChain, Google Gemini (GenAI)
*   **Database**: SQLite (via Prisma ORM)
*   **CLI Tools**: Commander, Inquirer, Ora, Chalk

### **Client (`zenitsu-cli-client`)**
*   **Framework**: Next.js 16 (App Router)
*   **UI Library**: React 19, Radix UI
*   **Styling**: Tailwind CSS v4, Lucide Icons
*   **State/Forms**: React Hook Form, Zod
*   **Auth**: Better-Auth

---

## 🚀 Getting Started

### Prerequisites
*   Node.js (v20 or higher)
*   npm or pnpm
*   Git

### Installation

1.  **Clone the repository**
    ```bash
    git clone https://github.com/suvankar11223/zenitsu-cli.git
    cd zenitsu-cli
    ```

2.  **Setup Server**
    ```bash
    cd server
    npm install
    # Copy .env.example to .env and fill in your API keys (GOOGLE_GENERATIVE_AI_API_KEY, etc.)
    cp .env.example .env
    npx prisma migrate dev
    ```

3.  **Setup Client**
    ```bash
    cd ../client
    npm install
    # Configure your environment variables
    cp .env.example .env.local
    ```

### Running the Project

You can run both the server and client concurrently.

**Start the Server (CLI Backend)**
```bash
# In /server directory
npm run dev
```

**Start the Client (Web Dashboard)**
```bash
# In /client directory
npm run dev
```

Visit `http://localhost:3000` to access the web dashboard. The server listens on `http://localhost:3005` by default. Set `NEXT_PUBLIC_AUTH_URL` in `client/.env.local` if the auth server is hosted elsewhere.

---

## 📖 Usage

### CLI Commands
Once the server is running and linked, you can use the `zenitsu` command globally (if linked) or via `npm run cli` in the server directory.

```bash
zenitsu login       # Authenticate with the web dashboard
zenitsu chat        # Start an AI chat session
zenitsu search "..." # Search the web for answers
```

---

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1.  Fork the project
2.  Create your feature branch (`git checkout -b feature/AmazingFeature`)
3.  Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4.  Push to the branch (`git push origin feature/AmazingFeature`)
5.  Open a Pull Request

---

## 📄 License

This project is licensed under the [ISC License](LICENSE).

## Codebase semantic search

The codebase indexer uses the Gemini Embeddings REST API directly (no LangChain runtime dependency). Set `GOOGLE_GENERATIVE_AI_API_KEY` in `server/.env` to enable semantic indexing. `GOOGLE_EMBEDDING_MODEL` is optional and defaults to `gemini-embedding-001`. Indexing skips environment files, credential files, private keys, dependency folders, and oversized files.

## Database migration note

The current Prisma schema and runtime are configured for SQLite. The repository's older migration history was generated for PostgreSQL and must not be applied to the SQLite database. CI validates the schema against a disposable SQLite database using `prisma db push`. Before using `prisma migrate deploy` in production, create and review a SQLite migration baseline and confirm whether any existing database needs to be baselined to preserve data.
