import { Router, type IRouter, type RequestHandler } from "express";

type StringRouteHandler = RequestHandler<Record<string, string>>;
type TypedRouter = Omit<IRouter, "get" | "post" | "put" | "patch" | "delete"> & {
  get: (path: string, ...handlers: StringRouteHandler[]) => TypedRouter;
  post: (path: string, ...handlers: StringRouteHandler[]) => TypedRouter;
  put: (path: string, ...handlers: StringRouteHandler[]) => TypedRouter;
  patch: (path: string, ...handlers: StringRouteHandler[]) => TypedRouter;
  delete: (path: string, ...handlers: StringRouteHandler[]) => TypedRouter;
};

export function createTypedRouter(options?: Parameters<typeof Router>[0]): TypedRouter {
  return Router(options) as unknown as TypedRouter;
}
