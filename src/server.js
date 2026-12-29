require("dotenv").config();
const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");

if (!process.env.VAULT_SERVICE_KEY || !process.env.REVIEWER_KEY) {
  console.error("Missing VAULT_SERVICE_KEY or REVIEWER_KEY in .env");
  process.exit(1);
}

const PRIVATE_KEY = fs.readFileSync(path.join(__dirname, "../keys/private.pem"), "utf8");
const REASONS = ["accident", "sick", "utilities"];
const TOKEN_TTL_SECONDS = 600;

// Demo storage: pending requests are lost if the server restarts.
const requests = new Map();

const same = (a, b) => {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const requireKey = (header, envName) => (req, res, next) =>
  same(req.get(header), process.env[envName])
    ? next()
    : res.status(401).json({ error: "Unauthorized" });

const asService = requireKey("x-service-key", "VAULT_SERVICE_KEY");
const asReviewer = requireKey("x-reviewer-key", "REVIEWER_KEY");

const app = express();
app.use(express.json({ limit: "10kb" }));

app.get("/health", (_, res) => res.json({ ok: true }));

// Vault -> VerifyMe: submit a withdrawal request
app.post("/requests", asService, (req, res) => {
  const { requestId, userId, amountCents, reason, details } = req.body;
  if (
    typeof requestId !== "string" || typeof userId !== "string" ||
    !Number.isInteger(amountCents) || amountCents <= 0 ||
    !REASONS.includes(reason)
  ) return res.status(400).json({ error: "Invalid request" });
  if (requests.has(requestId))
    return res.status(409).json({ error: "Request already exists" });

  requests.set(requestId, {
    requestId, userId, amountCents, reason,
    details: details && typeof details === "object" ? details : {},
    status: "pending", token: null,
    createdAt: new Date().toISOString(),
  });
  res.status(201).json({ requestId, status: "pending" });
});

// Reviewer: see pending requests (no tokens shown)
app.get("/requests", asReviewer, (_, res) => {
  const pending = [...requests.values()]
    .filter((r) => r.status === "pending")
    .map(({ token, ...r }) => r);
  res.json(pending);
});

// Reviewer: approve -> VerifyMe signs a token, kept for the vault only
app.post("/requests/:id/approve", asReviewer, (req, res) => {
  const r = requests.get(req.params.id);
  if (!r) return res.status(404).json({ error: "Not found" });
  if (r.status !== "pending") return res.status(409).json({ error: `Already ${r.status}` });

  r.token = jwt.sign(
    { rid: r.requestId, amt: r.amountCents, reason: r.reason },
    PRIVATE_KEY,
    {
      algorithm: "ES256",
      issuer: "verifyme",
      audience: "community-pay-vault",
      subject: r.userId,
      jwtid: crypto.randomUUID(),
      expiresIn: TOKEN_TTL_SECONDS,
    }
  );
  r.status = "approved";
  r.reviewedAt = new Date().toISOString();
  res.json({ requestId: r.requestId, status: "approved" });
});

app.post("/requests/:id/reject", asReviewer, (req, res) => {
  const r = requests.get(req.params.id);
  if (!r) return res.status(404).json({ error: "Not found" });
  if (r.status !== "pending") return res.status(409).json({ error: `Already ${r.status}` });
  r.status = "rejected";
  r.reviewedAt = new Date().toISOString();
  res.json({ requestId: r.requestId, status: "rejected" });
});

// Vault -> VerifyMe: check status, collect the token once approved
app.get("/requests/:id", asService, (req, res) => {
  const r = requests.get(req.params.id);
  if (!r) return res.status(404).json({ error: "Not found" });
  res.json({
    requestId: r.requestId,
    status: r.status,
    token: r.status === "approved" ? r.token : undefined,
  });
});

app.listen(process.env.PORT || 5000, () =>
  console.log(`VerifyMe on ${process.env.PORT || 5000}`));