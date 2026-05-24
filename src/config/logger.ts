import fs from "fs";
import path from "path";
import { Writable } from "stream";
import winston from "winston";

const LOG_DIR = path.join(process.cwd(), "logs");

// Custom Writable that rotates to a new file each day.
class DailyRotatingWritable extends Writable {
  private currentDate = "";
  private fileStream: fs.WriteStream | null = null;

  private getFileStream(): fs.WriteStream {
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    if (today !== this.currentDate) {
      this.fileStream?.end();
      if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
      this.fileStream = fs.createWriteStream(
        path.join(LOG_DIR, `${today}.log`),
        { flags: "a" },
      );
      this.currentDate = today;
    }
    return this.fileStream!;
  }

  _write(
    chunk: Buffer | string,
    _encoding: BufferEncoding,
    callback: () => void,
  ) {
    this.getFileStream().write(chunk, callback);
  }
}

const fmt = winston.format.combine(
  winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
  winston.format.printf(
    ({ timestamp, level, message }) =>
      `${timestamp} | ${level.toUpperCase()} | ${message}`,
  ),
);

const logger = winston.createLogger({
  level: "info",
  format: fmt,
  transports: [
    new winston.transports.Console(),
    new winston.transports.Stream({ stream: new DailyRotatingWritable() }),
  ],
});

export default logger;
