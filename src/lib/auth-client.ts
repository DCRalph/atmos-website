import { createAuthClient } from "better-auth/react";
import { type BetterAuthClientPlugin } from "better-auth/client";
import {
  genericOAuthClient,
  lastLoginMethodClient,
  magicLinkClient,
} from "better-auth/client/plugins";
import type { impersonation } from "~/server/impersonation";

export const authClient = createAuthClient({
  plugins: [
    lastLoginMethodClient(),
    genericOAuthClient(),
    magicLinkClient(),
    {
      id: "impersonation",
      $InferServerPlugin: {} as ReturnType<typeof impersonation>,
      // Without a body the client sends GET, and the endpoint is POST only.
      pathMethods: { "/impersonation/stop": "POST" },
    } satisfies BetterAuthClientPlugin,
  ],
});
