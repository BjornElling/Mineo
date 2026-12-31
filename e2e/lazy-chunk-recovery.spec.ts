import { expect, login, test } from './support/mineoTest';
import { BROWSER_LANE_TAG } from './support/lanes';

// Browserbanen er relevant her: Vites preloadError-signal og browserens 404-consolemelding er
// browsernære dele af den faktiske manglende-chunk-rejse.
test.describe('Lazy chunk recovery', { tag: BROWSER_LANE_TAG }, () => {
  test('viser recovery ved en faktisk manglende route-chunk og genindlæser først efter klik', async ({
    page,
    runtimeErrors,
  }) => {
    const missingChunkRequests: string[] = [];

    // Simulerer kun den eksterne fejl, som kontrakten beskriver: den allerede byggede, hash-navngivne
    // lazy chunk findes ikke længere på origin. Vite skal selv udløse `vite:preloadError`; testen må
    // ikke dispatch'e signalet direkte, for så ville den ikke bevise browserens dynamiske import.
    await page.route(/\/assets\/Erstatningsopgoerelse-[^/]+\.js$/, async (route) => {
      missingChunkRequests.push(route.request().url());
      await route.fulfill({
        status: 404,
        contentType: 'text/javascript',
        body: '',
      });
    });

    await login(page);
    await expect.poll(() => missingChunkRequests.length).toBeGreaterThan(0);

    const recoveryNotice = page.getByRole('alert').filter({
      hasText: 'En programdel skal genindlæses, før handlingen kan fortsætte.',
    });
    await expect(recoveryNotice).toBeVisible();
    // Genindlæsning kan afbryde en igangværende fontdownload, som Firefox så logger som
    // NS_BINDING_ABORTED. `document.fonts.ready` alene er ikke nok: den er også opfyldt, FØR en vægt er
    // taget i brug, og den kan så begynde at hente lige inden klikket. Derfor hentes alle erklærede
    // skrifter færdig, før testen klikker «Genindlæs nu».
    await page.evaluate(async () => {
      await Promise.all([...document.fonts].map((font) => font.load()));
      await document.fonts.ready;
    });
    await expect.poll(() => page.evaluate(() => (
      performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    )?.type ?? null))
      .toBe('navigate');

    await page.getByRole('button', { name: 'Genindlæs nu' }).click();

    await expect.poll(async () => {
      try {
        return await page.evaluate(() => (
          performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
        )?.type ?? null);
      } catch {
        return null;
      }
    }).toBe('reload');
    await expect(recoveryNotice).toBeVisible();
    // Firefox/WebKit rapporterer ikke nødvendigvis 404-consolefejlen eller gentager den fejlede
    // import efter reload. Det afgørende cross-browser-bevis er den første preload-fejl, synlig
    // recovery uden automatisk reload og den eksplicitte reload – ikke browserens logpolitik.
    //
    // Hvilken ordlyd browseren bruger om den fjernede chunk, er derimod timingafhængigt: Firefox melder
    // i nogle kørsler «Loading failed for the module with source …» i stedet for en 404-linje. En prøve,
    // der kun godtager «status of 404», er derfor flaky i Firefox på CI. Reglen er den
    // egentlige: enhver fejl skal handle om netop den chunk, testen selv har fjernet.
    const missingChunkPaths = [...new Set(missingChunkRequests.map((url) => new URL(url).pathname))];
    const isAboutMissingChunk = (message: string): boolean =>
      message.includes('status of 404') || missingChunkPaths.some((chunkPath) => message.includes(chunkPath));
    expect(runtimeErrors.filter((message) => !isAboutMissingChunk(message))).toEqual([]);
  });
});
