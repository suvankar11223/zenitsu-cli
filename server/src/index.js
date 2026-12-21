import "dotenv/config";

import express from "express";
import { auth } from "./lib/auth.js";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import cors from "cors";

const app = express();
const port = Number(process.env.PORT) || 3005;
const isProduction = process.env.NODE_ENV === "production";
const authSecret = process.env.BETTER_AUTH_SECRET;
const authUrl = process.env.BETTER_AUTH_URL || "http://localhost:3005";
const clientOrigins = (process.env.TRUSTED_ORIGINS || process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (isProduction) {
  if (!authSecret || authSecret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be set to a random value of at least 32 characters in production.");
  }
  if (!authUrl.startsWith("https://")) {
    throw new Error("BETTER_AUTH_URL must use HTTPS in production.");
  }
  if (clientOrigins.length === 0 || clientOrigins.some((origin) => !origin.startsWith("https://"))) {
    throw new Error("TRUSTED_ORIGINS must contain comma-separated HTTPS origins in production.");
  }
}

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