import { describe, expect, it } from 'vitest';
import { createQueue } from '@/server/queue';

describe('job queue', () => {
  it('runs a job end to end on the app database role', async () => {
    const boss = createQueue();
    await boss.start();
    try {
      const name = `test-${Date.now()}`;
      await boss.createQueue(name);
      const received = new Promise<unknown>((resolve) => {
        void boss.work<{ tenantId: string }>(name, { pollingIntervalSeconds: 0.5 }, async ([job]) => {
          resolve(job?.data);
        });
      });
      await boss.send(name, { tenantId: 'a1000000-0000-4000-8000-000000000001' });
      await expect(received).resolves.toEqual({ tenantId: 'a1000000-0000-4000-8000-000000000001' });
      await boss.deleteQueue(name);
    } finally {
      await boss.stop({ graceful: false });
    }
  });
});
