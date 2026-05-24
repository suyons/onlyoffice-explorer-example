import knex from "knex";
import path from "path";
import { env } from "@/config/env";

const db = knex({
  client: "better-sqlite3",
  connection: { filename: path.resolve(process.cwd(), env.sqlitePath) },
  useNullAsDefault: true,
});

// Use db.raw("SELECT ...") for all queries
export default db;
