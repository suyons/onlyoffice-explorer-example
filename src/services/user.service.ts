import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "@/config/env";
import db from "@/config/database";

const SALT_ROUNDS = 12;

export async function registerUser(username: string, password: string) {
  const existing = await db.raw<{ account_id: number }[]>(
    "SELECT account_id FROM user_accounts WHERE username = ? LIMIT 1",
    [username]
  );
  if (existing.length > 0) {
    throw new Error("Username already taken");
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  await db.raw(
    "INSERT INTO user_accounts (username, password_hash) VALUES (?, ?)",
    [username, passwordHash]
  );
}

export async function loginUser(username: string, password: string): Promise<string> {
  const result = await db.raw<{ account_id: number; password_hash: string }[]>(
    "SELECT account_id, password_hash FROM user_accounts WHERE username = ? LIMIT 1",
    [username]
  );
  const user = result[0];
  if (!user) throw new Error("Invalid username or password");

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) throw new Error("Invalid username or password");

  return jwt.sign({ sub: user.account_id, username }, env.jwtSecret, { expiresIn: "8h" });
}
