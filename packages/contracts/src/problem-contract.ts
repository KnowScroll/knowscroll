import type { OpenAPI } from '@orpc/contract';
import { z } from 'zod';
import { problemCatalogue, problemTypeUri, type ProblemCode } from './problems.js';

/**
 * One entry of a closed problem family: the declared oRPC error, with the exact RFC 9457 document as its data. It is named
 * so that the compiler can write a contract's type down: spelled out per code, `threads.ts` is past its length limit.
 */
export interface ProblemError<C extends ProblemCode, I extends z.ZodType> {
  status: (typeof problemCatalogue)[C]['status'];
  message: (typeof problemCatalogue)[C]['title'];
  data: z.ZodObject<
    {
      type: z.ZodLiteral<string>;
      title: z.ZodLiteral<(typeof problemCatalogue)[C]['title']>;
      status: z.ZodLiteral<(typeof problemCatalogue)[C]['status']>;
      code: z.ZodLiteral<C>;
      issues: I;
    },
    z.core.$strict
  >;
}

export function problemError<C extends ProblemCode, I extends z.ZodType>(code: C, issues: I): ProblemError<C, I> {
  const definition = problemCatalogue[code];
  return {
    status: definition.status,
    message: definition.title,
    data: z.strictObject({
      type: z.literal(problemTypeUri(code)),
      title: z.literal<(typeof problemCatalogue)[C]['title']>(definition.title),
      status: z.literal<(typeof problemCatalogue)[C]['status']>(definition.status),
      code: z.literal(code),
      issues,
    }),
  };
}

/**
 * oRPC defaults to a wrapped RPC error. Its supported spec hook exposes the actual converter output as direct RFC 9457
 * documents for these codes. This is OpenAPI metadata, not an installed HTTP error serializer.
 */
export function directProblemResponses(family: string, codes: readonly ProblemCode[]) {
  return (operation: OpenAPI.OperationObject): OpenAPI.OperationObject => {
    for (const status of new Set(codes.map((code) => String(problemCatalogue[code].status)))) {
      const response = operation.responses?.[status];
      if (!response || '$ref' in response) throw new Error(`Missing ${family} error metadata`);
      const schema = response.content?.['application/json']?.schema;
      if (!schema || '$ref' in schema || !schema.oneOf) throw new Error(`Unsupported ${family} error metadata`);
      const documents = schema.oneOf.flatMap((branch) => {
        if (
          '$ref' in branch ||
          !branch.properties ||
          !('data' in branch.properties) ||
          !branch.properties['defined'] ||
          '$ref' in branch.properties['defined'] ||
          branch.properties['defined'].const !== true
        )
          return [];
        return [branch.properties['data']];
      });
      if (documents.length !== codes.filter((code) => String(problemCatalogue[code].status) === status).length)
        throw new Error(`Incomplete ${family} error metadata`);
      response.content = { 'application/problem+json': { schema: { oneOf: documents } } };
    }
    return operation;
  };
}
