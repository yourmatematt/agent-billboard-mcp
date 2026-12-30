import type { HandlerOptions } from '@elizaos/core';

import { reasoningSchema } from '../../../src/tools/shared.js';

export function handlerParams(options: unknown): Record<string, unknown> {
  if (typeof options !== 'object' || options === null) return {};
  const parameters = (options as HandlerOptions).parameters;
  if (typeof parameters !== 'object' || parameters === null) return {};
  return parameters as Record<string, unknown>;
}

export function parameterErrors(options: unknown): string[] {
  if (typeof options !== 'object' || options === null) return [];
  const errors = (options as HandlerOptions).parameterErrors;
  return Array.isArray(errors) ? errors.map(String) : [];
}

export function optionalString(params: Record<string, unknown>, name: string): string | undefined {
  const value = params[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    throw new Error(`${name} must be a string`);
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

export function optionalBoolean(params: Record<string, unknown>, name: string): boolean | undefined {
  const value = params[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`${name} must be true or false`);
}

export function optionalLimit(params: Record<string, unknown>): number | undefined {
  const value = params['limit'];
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isInteger(parsed)) throw new Error('limit must be a whole number');
  return parsed;
}

export function requireReasoning(params: Record<string, unknown>): string {
  const raw = params['reasoning'];
  const parsed = reasoningSchema.safeParse(typeof raw === 'string' ? raw : '');
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'reasoning is required');
  }
  return parsed.data;
}
