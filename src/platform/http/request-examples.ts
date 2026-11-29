import { z } from 'zod';

interface RegisteredExample {
  schema: z.ZodType;
  example: unknown;
}

const registered: RegisteredExample[] = [];

/**
 * Attaches a request example to a body schema, for the OpenAPI document and
 * the Apidog project (#58). The example appears as the body's `example`.
 *
 * The schema object itself is not replaced (unlike `.meta()`, which returns a
 * copy), so it can be called after the export, and metadata the schema already
 * has (an `id`, a description) is kept. `example` is typed as the schema's
 * input, and `test/openapi-examples.e2e-spec.ts` parses every registered
 * example with its schema, so an example cannot drift from the contract.
 */
export function requestExample<T extends z.ZodType>(schema: T, example: z.input<T>): void {
  z.globalRegistry.add(schema, { ...z.globalRegistry.get(schema), examples: [example] });
  registered.push({ schema, example });
}

/** Every example registered so far (the test checks each against its schema). */
export function registeredRequestExamples(): readonly RegisteredExample[] {
  return registered;
}
