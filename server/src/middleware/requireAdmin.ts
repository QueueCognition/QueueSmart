import type { RequestHandler } from "express";
import { AuthError } from "../utils/errors";
import { currentUser } from "../utils/currentUser";

export const requireAdmin: RequestHandler = (_req, res, next) => {
  const user = currentUser(res);

  if (user.role !== "admin") {
    next(new AuthError("Administrator access required", 403));
    return;
  }

  next();
};
