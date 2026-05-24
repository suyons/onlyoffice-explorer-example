import dotenv from "dotenv";
dotenv.config({ path: `.env.${process.env.NODE_ENV}` });

export const env = {
  httpPort: parseInt(process.env.HTTP_PORT ?? "", 10),
  jwtSecret: process.env.JWT_SECRET ?? "",
  onlyofficeServer: process.env.ONLYOFFICE_SERVER ?? "",
  onlyofficeJwtSecret: process.env.ONLYOFFICE_JWT_SECRET ?? "",
  sqlitePath: process.env.SQLITE_PATH ?? "",
};
