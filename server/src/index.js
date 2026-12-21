import express from "express";
import { auth } from "./lib/auth.js";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import cors from "cors";

const app = express();
const port = Number(process.env.PORT) || 3005;
const clientOrigins = (process.env.TRUSTED_ORIGINS || process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: clientOrigins,
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true,
  })
);

app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json());

// Fixed: This endpoint now properly handles Bearer token authentication
app.get("/api/me", async (req, res) => {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session) {
      return res.status(401).json({ error: "No active session" });
    }

    return res.json(session);
  } catch (error) {
    console.error("Session error:", error);
    return res.status(500).json({ error: "Failed to get session" });
  }
});

app.get("/device", async (req, res) => {
  const { user_code } = req.query; // Fixed: should be req.query, not req.params
  const redirectUrl = new URL("/device", clientOrigins[0] || "http://localhost:3000");
  if (typeof user_code === "string") redirectUrl.searchParams.set("user_code", user_code);
  res.redirect(redirectUrl.toString());
});

// Redirect root path to client app
app.get("/", (req, res) => {
  res.redirect(clientOrigins[0] || "http://localhost:3000");
});

app.listen(port, () => {
  console.log(` app listening on port ${port}`);
});