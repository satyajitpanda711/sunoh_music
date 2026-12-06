import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

const JWT_SECRET =
  process.env.JWT_SECRET || "sunoh-dev-jwt-secret-change-in-prod";
const JWT_EXPIRES_IN = "60d";

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

export function signAuthToken(userId: string): string {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function extractUserIdFromHeader(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  if (!token) return null;


  
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { sub?: unknown };
    if (
      typeof payload.sub === "string" &&
      mongoose.isValidObjectId(payload.sub)
    ) {
      return payload.sub;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Attaches req.userId if a valid Bearer JWT is present; continues either way.
 */
export function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const userId = extractUserIdFromHeader(req);
  if (userId) {
    req.userId = userId;
  }
  next();
}

/**
 * Requires a valid Bearer JWT, returning 401 otherwise.
 */
export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const userId = extractUserIdFromHeader(req);
  if (!userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  req.userId = userId;
  next();
}
