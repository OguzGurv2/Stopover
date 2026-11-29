import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  Catch,
  HttpException,
  Injectable,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import {
  API_ROUTES,
  HTTP_HEADER,
  MEASURED_OPERATIONS,
  ServiceError,
  type CacheStatus,
  type ErrorCode,
  type ReliabilitySnapshotQuery,
  type RequestRecord,
} from '@stopover/contracts';
import { summariseRequests } from '@stopover/domain';
import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

export const CACHE_HEADER = 'X-Stopover-Cache';

export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw ServiceError.fromZodError(result.error);
  return result.data;
}

const measuredRoutes = new Map(
  MEASURED_OPERATIONS.map((operation) => {
    const { method, path } = API_ROUTES[operation];
    return [`${method} ${path}`, operation];
  }),
);

const RECORD_LIMIT = 50_000;

@Injectable()
export class ApiTelemetry {
  private readonly records: RequestRecord[] = [];
  private nextIndex = 0;

  readonly middleware = (request: Request, response: Response, next: NextFunction): void => {
    const id = randomUUID();
    const startedAt = Date.now();
    const start = performance.now();
    response.setHeader(HTTP_HEADER.requestId, id);
    response.setHeader('Cache-Control', 'no-store');

    response.once('close', () => {
      const route = request.route as { path?: string } | undefined;
      const operation = measuredRoutes.get(`${request.method} ${route?.path ?? ''}`);
      const durationMs = performance.now() - start;
      const outcome = !response.writableFinished
        ? 'aborted'
        : response.statusCode >= 400
          ? 'error'
          : 'ok';
      const errorCode =
        outcome === 'error'
          ? ((response.locals.errorCode as ErrorCode | undefined) ?? 'INTERNAL')
          : null;
      const cache = (response.getHeader(CACHE_HEADER) as CacheStatus | undefined) ?? null;

      console.log(
        JSON.stringify({
          event: 'request',
          requestId: id,
          startedAt,
          method: request.method,
          route: route?.path ?? null,
          status: response.statusCode,
          durationMs,
          outcome,
          errorCode,
          cache,
        }),
      );

      if (!operation) return;
      this.records[this.nextIndex] = {
        id,
        operation,
        startedAt,
        durationMs,
        outcome,
        errorCode,
        cache,
        attempts: 1,
        retriedOn: [],
        faults: [],
        source: 'measured-local-api',
      };
      this.nextIndex = (this.nextIndex + 1) % RECORD_LIMIT;
    });

    next();
  };

  snapshot(query: ReliabilitySnapshotQuery) {
    if (query.source !== 'measured-local-api') {
      throw new ServiceError('UNAVAILABLE', 'Only local API measurements are available here');
    }
    return summariseRequests(this.records, { ...query, generatedAt: Date.now() });
  }
}

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = String(response.getHeader(HTTP_HEADER.requestId) ?? randomUUID());
    const error = this.toServiceError(exception, requestId);
    response.locals.errorCode = error.code;
    response.status(error.httpStatus).json(error.toEnvelope());
  }

  private toServiceError(exception: unknown, requestId: string): ServiceError {
    if (ServiceError.is(exception)) {
      return new ServiceError(exception.code, exception.message, {
        requestId,
        ...(exception.details === undefined ? {} : { details: exception.details }),
      });
    }
    const status = exception instanceof HttpException ? exception.getStatus() : undefined;
    if (status === 404) return new ServiceError('NOT_FOUND', 'Route not found', { requestId });
    if (status !== undefined && status >= 400 && status < 500) {
      return new ServiceError('VALIDATION_FAILED', 'Invalid request', { requestId });
    }
    console.error(
      JSON.stringify({
        event: 'request_error',
        requestId,
        errorName: exception instanceof Error ? exception.name : null,
      }),
    );
    return new ServiceError('INTERNAL', 'An unexpected error occurred', { requestId });
  }
}
