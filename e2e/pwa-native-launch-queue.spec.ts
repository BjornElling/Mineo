import { expect, test } from './support/mineoTest';
import { BROWSER_LANE_TAG } from './support/lanes';

// Chrome og Edge leverer det API, Mineo bruger til at modtage filer fra operativsystemet.
test('Chromium eksponerer det native LaunchQueue-objekt', { tag: BROWSER_LANE_TAG }, async ({ page, runtimeErrors }) => {
  await page.goto('/');

  const launchQueueShape = await page.evaluate(() => {
    const queue = (window as Window & { launchQueue?: unknown }).launchQueue;
    return {
      objectTag: Object.prototype.toString.call(queue),
      setConsumer: typeof (queue as { setConsumer?: unknown } | null)?.setConsumer,
    };
  });

  expect(launchQueueShape).toEqual({
    objectTag: '[object LaunchQueue]',
    setConsumer: 'function',
  });
  expect(runtimeErrors).toEqual([]);
});
