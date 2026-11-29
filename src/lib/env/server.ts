import "server-only";

import { formatEnvError, serverEnvSchema } from "./schema";

const parsed = serverEnvSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(formatEnvError(parsed.error));
}

export const serverEnv = parsed.data;
