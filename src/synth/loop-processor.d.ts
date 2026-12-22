// What TypeScript needs to know about loop-processor.js (used by the tests).
declare global {
  class LoopCore {
    constructor(sampleRate: number, tell: (message: { type: string; id: number }) => void);
    receive(message: Record<string, unknown> & { type: string }): void;
    process(input: Float32Array[], output: Float32Array[], firstFrame: number): void;
  }
}
export {};
