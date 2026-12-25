
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import { config } from '../config.js';

export interface FxQuote {
  rate: number;
  asOf: string;
  source: 'api' | 'cache' | 'none';
}

/**
 * STAGE 2: Cache-aside pattern.
 * Check Redis first. If the rate is missing, fetch from the FX API
 * and store the result in Redis with a short TTL.
 */
@Injectable()
export class FxClient implements OnModuleDestroy {
  private readonly logger = new Logger(FxClient.name);

  private readonly redis = new Redis(config.redisUrl, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 1000,
  });

  constructor() {
    this.redis.on('error', (err) => {
      this.logger.warn(`Redis connection error: ${err.message}`);
    });
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }

  async getRate(base: string, quote: string): Promise<FxQuote> {
    if (base === quote) {
      return {
        rate: 1,
        asOf: new Date().toISOString(),
        source: 'none',
      };
    }

    const key = `fx:${base}-${quote}`;

    // 1. Try getting the rate from Redis.
    try {
      const cached = await this.redis.get(key);

      if (cached) {
        const value = JSON.parse(cached) as {
          rate: number;
          asOf: string;
        };

        return {
          rate: value.rate,
          asOf: value.asOf,
          source: 'cache',
        };
      }
    } catch {
      // If Redis fails, continue to the FX API.
    }

    // 2. Cache miss: fetch a fresh rate.
    const fresh = await this.fetchFromApi(base, quote);

    // 3. Save the rate to Redis for future requests.
    try {
      await this.redis.set(
        key,
        JSON.stringify({
          rate: fresh.rate,
          asOf: fresh.asOf,
        }),
        'EX',
        config.fxCacheTtlSeconds,
      );
    } catch {
      this.logger.warn('Could not cache FX rate in Redis');
    }

    return fresh;
  }

  private async fetchFromApi(
    base: string,
    quote: string,
  ): Promise<FxQuote> {
    let res: Response;

    try {
      res = await fetch(
        `${config.fxApiUrl}/rates/${base}-${quote}`,
        {
          signal: AbortSignal.timeout(3000),
        },
      );
    } catch {
      throw new ServiceUnavailableException('FX service unreachable');
    }

    if (res.status === 404) {
      throw new ServiceUnavailableException(
        `Currency ${quote} not supported`,
      );
    }

    if (!res.ok) {
      throw new ServiceUnavailableException(
        `FX service returned ${res.status}`,
      );
    }

    const body = (await res.json()) as {
      rate: number;
      asOf: string;
    };

    return {
      rate: body.rate,
      asOf: body.asOf,
      source: 'api',
    };
  }
}
