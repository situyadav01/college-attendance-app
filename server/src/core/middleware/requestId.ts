import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

declare module "express-serve-static-core" {
  interface Request {
    id?: string;
    user?: {
      _id: unknown;
      role: string;
      name: string;
      email: string;
      [key: string]: unknown;
    };
  }
}

const SAFE_ID = /^[a-zA-Z0-9_-]{8,64}$/;

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header("x-request-id");
  const id = incoming && SAFE_ID.test(incoming) ? incoming : crypto.randomUUID();
  req.id = id;
  res.setHeader("X-Request-Id", id);
  next();
}
