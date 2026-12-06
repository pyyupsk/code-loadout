import { readFileSync } from 'node:fs';

import { z } from 'zod';

export const EXTENSION_ID = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$/i, {
    error: ({ input }) => `Expected publisher.extension, got ${JSON.stringify(input)}`,
  })
  .transform((id) => id.toLowerCase());

export function readConfig<Schema extends z.ZodType>(file: string, schema: Schema) {
  let text: string;

  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return undefined;
    }

    throw error;
  }

  let data: unknown;

  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON in ${file}`, { cause: error });
  }

  const result = schema.safeParse(data);

  if (!result.success) {
    const issues = result.error.issues.map(
      ({ path, message }) => `  ${path.join('.') || 'config'}: ${message}`,
    );

    throw new Error(`Invalid config in ${file}\n${issues.join('\n')}`);
  }

  return result.data;
}
