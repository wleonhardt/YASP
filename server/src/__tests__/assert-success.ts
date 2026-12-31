import type { AckResult, AckSuccess } from "@yasp/shared";

/** Narrow the result and preserve the service's diagnostic when setup fails. */
export function assertSuccess<T>(result: AckResult<T>): asserts result is AckSuccess<T> {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
}
