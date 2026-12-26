import 'server-only';

/** Thrown inside a transaction to undo its writes and answer with a refusal. */
export class Refusal<R> extends Error {
  constructor(readonly result: R) {
    super('refused');
  }
}

/** Runs what may throw one, and answers with it. */
export async function refusable<R>(run: () => Promise<R>): Promise<R> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof Refusal) return err.result as R;
    throw err;
  }
}
