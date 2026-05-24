import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "@/config/env";

export interface AuthUser {
  accountId: number;
  username: string;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.get("Authorization");
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ status: false, message: "Unauthorized" });
    return;
  }
  try {
    const payload = jwt.verify(header.slice(7), env.jwtSecret) as unknown as { sub: number; username: string };
    res.locals.user = { accountId: payload.sub, username: payload.username } as AuthUser;
    next();
  } catch {
    res.status(401).json({ status: false, message: "Invalid or expired token" });
  }
}
