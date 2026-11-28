import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

const DEFAULT_PORT = 4000;

const app = await NestFactory.create(AppModule);
const port = Number(process.env.PORT ?? DEFAULT_PORT);
await app.listen(port);
console.log(`API listening on http://localhost:${port}`);
