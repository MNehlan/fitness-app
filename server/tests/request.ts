import request from "supertest";
import { env } from "../src/config/env.js";

const trustedOrigin = new URL(env.CLIENT_URL).origin;
const stateChangingMethods = new Set(["post", "put", "patch", "delete"]);

const addTrustedOrigin = <T extends object>(client: T): T =>
  new Proxy(client, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver) as unknown;
      if (typeof property === "string" && stateChangingMethods.has(property) && typeof value === "function") {
        return (...args: unknown[]) => (value as (...values: unknown[]) => { set: (name: string, value: string) => unknown })
          .apply(target, args)
          .set("Origin", trustedOrigin);
      }
      return value;
    },
  });

export const requestWithOrigin = (app: Parameters<typeof request>[0]) => addTrustedOrigin(request(app));
export const requestAgentWithOrigin = (app: Parameters<typeof request.agent>[0]) => addTrustedOrigin(request.agent(app));
