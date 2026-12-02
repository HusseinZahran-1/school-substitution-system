import type { MiddlewareHandler } from "hono";
import { ApiError, type App } from "./common";

export function permit(permission: string): MiddlewareHandler<App> {
  return async (c, next) => {
    const account = c.get("account");
    if (account.role !== "MANAGER" && !account.permissions.includes(permission)) {
      throw new ApiError(403, "ليس لديك صلاحية لتنفيذ هذا الإجراء");
    }
    await next();
  };
}
export const manager = permit("manager");
