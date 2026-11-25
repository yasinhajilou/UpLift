const { randomBytes } = require("node:crypto");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const JWT_SECRET = process.env.JWT_SECRET || randomBytes(32).toString("hex");
const deletingAccounts = new Set();

async function readActiveUser(req) {
  const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || "")?.[1];
  if (!token) return null;

  let claims;
  try {
    claims = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return null;
  }

  const id = String(claims.userId);
  if (!/^[a-zA-Z0-9_-]+$/.test(id) || !claims.userId || deletingAccounts.has(id)) return null;
  const user = await User.findById(id);
  return user && user.email === claims.email && !deletingAccounts.has(id)
    ? { userId: user.id, email: user.email }
    : null;
}

async function verifyToken(req, res, next) {
  try {
    req.user = await readActiveUser(req);
    if (!req.user) return res.status(401).json({ message: "Please sign in to an active account." });
    next();
  } catch {
    res.status(503).json({ message: "Could not verify your account. Please try again." });
  }
}

async function optionalAuth(req, res, next) {
  try {
    req.user = await readActiveUser(req);
  } catch {
    req.user = null;
  }
  next();
}

module.exports = { verifyToken, optionalAuth, JWT_SECRET, deletingAccounts };
