import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_BASE_URL: z.url().refine((value) => new URL(value).protocol === 'https:', 'HTTPS required'),
  DATABASE_URL: z.url(),
  GATEWAY_SECRET_FILE: z.string().min(1),
  GEOIP_DATABASE_PATH: z.string().min(1),
});
export type Config = z.infer<typeof configSchema>;

/** Never include supplied values in configuration errors. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid or missing configuration: ${fields}`);
  }
  return result.data;
}
