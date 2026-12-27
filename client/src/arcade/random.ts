/** FNV-1a, 32-bit. */
export function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

/** mulberry32: a small seeded generator returning floats in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Picks one item per round from a per-room shuffle of `items`.
 *
 * Every client derives the same answer from values already in
 * `PublicRoomState`, so the server is not involved. Each room walks its own
 * shuffled order one round at a time, which means a room sees every item
 * before any repeats and never sees the same item in two consecutive rounds.
 */
export function pickForRound<T>(items: readonly T[], seed: string, roundNumber: number): T {
  const order = [...items];
  const random = seededRandom(hash(seed));
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return order[(roundNumber - 1) % order.length];
}
