/** One event of node:test's stream, as far as this reporter reads it. */
export type TestEvent = { type: string; data?: Record<string, unknown> };
export default function testFacts(source: Iterable<TestEvent> | AsyncIterable<TestEvent>): AsyncGenerator<string>;
