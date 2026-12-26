import mongoose from "mongoose";
import { logger } from "./logger";

export async function connectDB(mongoUri: string): Promise<void> {
  await mongoose.connect(mongoUri);
  logger.info("MongoDB connected");
}

export async function disconnectDB(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info("MongoDB disconnected");
  }
}

export function isDbReady(): boolean {
  return mongoose.connection.readyState === 1;
}
