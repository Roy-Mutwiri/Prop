import { EventEmitter } from 'events';

/** The small subset of the Redis client surface Aurum Funded uses. */
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
  mget(keys: string[]): Promise<(string | null)[]>;
  // Atomic counter + TTL — used by the rate limiter (fixed window).
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  publish(channel: string, message: string): Promise<number> | number;
  subscribe(channel: string): Promise<unknown>;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  quit(): Promise<unknown>;
}

/**
 * In-process Redis shim for no-Docker dev mode. Implements just the KV + pub/sub subset
 * Aurum uses. A single shared instance backs the "client", "publisher" and "subscriber",
 * so a publish is delivered to subscribers in the same process (which is all of dev).
 * NOT for production — real Redis is used when REDIS_DRIVER=redis.
 */
export class InProcRedis extends EventEmitter implements RedisLike {
  private readonly store = new Map<string, string>();
  private readonly expiries = new Map<string, NodeJS.Timeout>();
  private readonly channels = new Set<string>();

  get(key: string): Promise<string | null> {
    return Promise.resolve(this.store.get(key) ?? null);
  }

  set(key: string, value: string): Promise<'OK'> {
    this.store.set(key, value);
    return Promise.resolve('OK');
  }

  mget(keys: string[]): Promise<(string | null)[]> {
    return Promise.resolve(keys.map((k) => this.store.get(k) ?? null));
  }

  incr(key: string): Promise<number> {
    const next = Number(this.store.get(key) ?? '0') + 1;
    this.store.set(key, String(next));
    return Promise.resolve(next);
  }

  expire(key: string, seconds: number): Promise<number> {
    const existing = this.expiries.get(key);
    if (existing) clearTimeout(existing);
    const t = setTimeout(() => {
      this.store.delete(key);
      this.expiries.delete(key);
    }, seconds * 1000);
    // Don't keep the event loop alive for a dev-only counter.
    if (typeof t.unref === 'function') t.unref();
    this.expiries.set(key, t);
    return Promise.resolve(1);
  }

  subscribe(channel: string): Promise<number> {
    this.channels.add(channel);
    return Promise.resolve(this.channels.size);
  }

  publish(channel: string, message: string): number {
    if (this.channels.has(channel)) this.emit('message', channel, message);
    return 1;
  }

  quit(): Promise<'OK'> {
    this.removeAllListeners();
    for (const t of this.expiries.values()) clearTimeout(t);
    this.expiries.clear();
    this.store.clear();
    this.channels.clear();
    return Promise.resolve('OK');
  }
}
