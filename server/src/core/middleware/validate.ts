import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { validationError } from "../errors";

interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) {
        const result = schemas.body.safeParse(req.body);
        if (!result.success) {
          return next(
            validationError(
              "Invalid request body",
              result.error.issues.map((i) => ({
                field: i.path.join(".") || undefined,
                message: i.message,
              }))
            )
          );
        }
        req.body = result.data;
      }

      if (schemas.query) {
        const result = schemas.query.safeParse(req.query);
        if (!result.success) {
          return next(
            validationError(
              "Invalid query parameters",
              result.error.issues.map((i) => ({
                field: i.path.join(".") || undefined,
                message: i.message,
              }))
            )
          );
        }
        req.query = result.data;
      }

      if (schemas.params) {
        const result = schemas.params.safeParse(req.params);
        if (!result.success) {
          return next(
            validationError(
              "Invalid path parameters",
              result.error.issues.map((i) => ({
                field: i.path.join(".") || undefined,
                message: i.message,
              }))
            )
          );
        }
        req.params = result.data;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
