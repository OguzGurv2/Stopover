import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { CacheStatus } from '@stopover/contracts';
import { Redis } from 'ioredis';

@Injectable()
export class ReadCache implements OnModuleInit, OnModuleDestroy {
  private readonly redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout: 500,
    commandTimeout: 250,
    maxRetriesPerRequest: 0,
  });

  onModuleInit(): void {
    this.redis.on('error', () => {
      console.warn(JSON.stringify({ event: 'dependency_error', dependency: 'redis' }));
    });
    void this.redis.connect().catch(() => undefined);
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }

  async read<T>(
    key: string | null,
    ttlSeconds: number,
    load: () => T | Promise<T>,
  ): Promise<{ value: T; cache: CacheStatus }> {
    if (key === null || this.redis.status !== 'ready') {
      return { value: await load(), cache: 'bypass' };
    }

    try {
      const cached = await this.redis.get(key);
      if (cached !== null) return { value: JSON.parse(cached) as T, cache: 'hit' };
    } catch {
      return { value: await load(), cache: 'bypass' };
    }

    const value = await load();
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      return { value, cache: 'miss' };
    } catch {
      return { value, cache: 'bypass' };
    }
  }
}
