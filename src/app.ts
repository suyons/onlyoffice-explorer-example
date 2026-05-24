import db from "@/config/database";
import { env } from "@/config/env";
import logger from "@/config/logger";
import fileRouter from "@/routes/file.route";
import officeRouter from "@/routes/office.route";
import userRouter from "@/routes/user.route";
import express from "express";
import path from "path";

const app = express();

// 미들웨어 정의
app.use(express.json());
app.use((req, _res, next) => {
  logger.info(`${req.method} ${req.url}`);
  next();
});

// Static assets — public/explorer/index.html is served at /explorer/ automatically
app.use(express.static(path.join(process.cwd(), "public")));

// 라우터 등록
app.use("/api/office", officeRouter);
app.use("/api/file", fileRouter);
app.use("/api/user", userRouter);

// 서버 시작
const HTTP_PORT = env.httpPort;
app.listen(HTTP_PORT, async () => {
  try {
    await db.raw("SELECT 1");
    logger.info(`Database connected (sqlite)`);
  } catch (err) {
    logger.error(`Database connection failed: ${err}`);
  }
  logger.info(`Server is running on HTTP port ${HTTP_PORT}`);
});
