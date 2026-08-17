import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { FastifyRequest } from 'fastify';
import { RedisService } from '../redis/redis.service';

export interface RateLimitOptions {
  /** Max requests per window. Falls back to RATE_LIMIT_MAX. */
  max?: number;
  /** Window length in seconds. Falls back to RATE_LIMIT_WINDOW_SEC. */
  windowSec?: number;
  /** Stable label for the counter key (defaults to the route path). */
  key?: string;
}

export const RATE_LIMIT_KEY = 'rate_limit_options';

/**
 * Per-route rate limit. Redis-backed fixed-window counter keyed by client IP + label, so it works
 * against real Redis (atomic INCR) and the in-process shim alike. Applied to auth endpoints now;
 * reused on checkout/payout endpoints in later phases. On breach → HTTP 429 `rate_limited`.
 */
export const RateLimit = (opts: RateLimitOptions = {}): MethodDecorator & ClassDecorator =>
  SetMetadata(RATE_LIMIT_KEY, opts);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const opts = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!opts) return true; // no @RateLimit → not limited

    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const windowSec = opts.windowSec ?? this.config.get<number>('RATE_LIMIT_WINDOW_SEC', 60);
    const max = opts.max ?? this.config.get<number>('RATE_LIMIT_MAX', 20);
    const label = opts.key ?? `${req.method}:${req.routeOptions?.url ?? req.url}`;
    const ip = req.ip ?? 'unknown';
    // Fixed window: bucket the current time into windowSec-sized slots.
    const slot = Math.floor(Date.now() / 1000 / windowSec);
    const redisKey = `rl:${label}:${ip}:${slot}`;

    const count = await this.redis.client.incr(redisKey);
    if (count === 1) await this.redis.client.expire(redisKey, windowSec);

    if (count > max) {
      // 429 → mapped to the `rate_limited` envelope code by HttpExceptionFilter.
      const { HttpException, HttpStatus } = await import('@nestjs/common');
      throw new HttpException('Too many requests. Please slow down and try again shortly.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
