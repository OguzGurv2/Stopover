import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { HTTP_HEADER } from '@stopover/contracts';
import { AppModule } from './app.module.js';
import { ApiErrorFilter, ApiTelemetry, CACHE_HEADER } from './http.js';

const DEFAULT_PORT = 4000;

const app = await NestFactory.create(AppModule);
const port = Number(process.env.PORT ?? DEFAULT_PORT);
app.use(app.get(ApiTelemetry).middleware);
app.useGlobalFilters(new ApiErrorFilter());
app.enableCors({
  origin: [/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/],
  exposedHeaders: [HTTP_HEADER.requestId, CACHE_HEADER],
});
app.enableShutdownHooks();
await app.listen(port, '127.0.0.1');
console.log(JSON.stringify({ event: 'listening', url: `http://127.0.0.1:${port}` }));
