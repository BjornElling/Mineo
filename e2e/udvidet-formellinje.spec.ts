import { type Locator, type Page } from '@playwright/test';

import { expect, login, openPage, setFieldValueAndSettle, test } from './support/mineoTest';
import { BROWSER_LANE_TAG } from './support/lanes';

/**
 * Den udvidede formellinje (`input-field-behavior-contract.md` §2.2a).
 *
 * Det, jsdom ikke kan måle, og som derfor står her: at linjen faktisk LÆGGER SIG OVEN PÅ feltet uden at
 * flytte siden, at den holder sig inden for et lille vindue, og at Enter/Tab/Escape i linjen giver feltets
 * egen, rigtige fokusflytning i browseren.
 */

const formellinje = (page: Page): Locator => page.locator('[data-mineo-expanded-formula-editor="true"] textarea:not([aria-hidden="true"])');

/**
 * Åbn et felt med en formel ad totrins-aktiveringen (§1.1a): klik 1 fokuserer, klik 2 på det fokuserede felt
 * åbner editoren. To adskilte klik frem for et dobbeltklik, så åbningen ikke afhænger af browserens
 * dobbeltklik-interval.
 */
const aabnMedToKlik = async (field: Locator, page: Page): Promise<Locator> => {
  // Efter Escape står fokus stadig i feltet; så er klik 1 allerede taget.
  if (!(await field.evaluate((el) => el === document.activeElement))) {
    await field.click();
    await expect(field).toBeFocused();
  }
  await field.click();
  const linje = formellinje(page);
  await expect(linje).toBeVisible();
  await expect(linje).toBeFocused();
  return linje;
};

// Feltets EGET `<input>`. Mens linjen er åben, bærer den samme tilgængelige navn (den ER feltet), så et
// rolleopslag ville ramme begge.
const aarsloenFelt = (page: Page): Locator => page.locator("input[name='aslAarsloen']");

const aabnEetOplysninger = async (page: Page): Promise<void> => {
  await openPage(page, 'Erhvervsevnetab');
  await page.getByRole('tab', { name: 'EET oplysninger' }).click();
};

// `@browsere`: linjen hviler på motorafhængig adfærd – fokusovergang til en portal, Enter/Tab afleveret til
// feltet som programmatisk keydown, CSS-zoom på en portaleret boks, ombrydning i et tekstområde og browserens
// egen fortrydelseshistorik.
test.describe('udvidet formellinje', { tag: BROWSER_LANE_TAG }, () => {
  test('formularfelt: lægger sig over feltet uden at flytte siden; Enter, Escape og Tab virker som i feltet', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await login(page);
    await aabnEetOplysninger(page);

    const felt = aarsloenFelt(page);
    await setFieldValueAndSettle(felt, '400000+5000');
    await expect(felt).toHaveValue('405.000');

    // Feltets synlige ramme (inkl. «kr.»), som linjen skal dække – ikke kun tekstfeltet inden i den.
    const feltRamme = felt.locator('xpath=ancestor::*[contains(@class,"MuiInputBase-root")][1]');
    const feltFoer = await feltRamme.boundingBox();
    const linje = await aabnMedToKlik(felt, page);
    await expect(felt).toHaveValue('400000+5000');
    await expect(linje).toHaveValue('400000+5000');

    // Skærmlæseren møder ét felt med feltets navn – linjen – og ikke også det tildækkede felt.
    const feltNavn = await linje.getAttribute('aria-label');
    expect(feltNavn).toBeTruthy();
    await expect(felt).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByRole('textbox', { name: feltNavn!, exact: true })).toHaveCount(1);
    await expect(page.getByRole('textbox', { name: feltNavn!, exact: true })).toBeFocused();

    // Linjen dækker feltet og er mindst lige så bred – men feltet (og dermed siden) står stille.
    const feltUnder = await feltRamme.boundingBox();
    const linjeBoks = await linje.locator('xpath=ancestor::*[@data-mineo-expanded-formula-editor="true"][1]').boundingBox();
    expect(feltFoer).not.toBeNull();
    expect(feltUnder).toEqual(feltFoer);
    expect(linjeBoks).not.toBeNull();
    if (feltFoer === null || linjeBoks === null) throw new Error('Mangler geometri.');
    expect(linjeBoks.width).toBeGreaterThanOrEqual(feltFoer.width - 1);
    expect(linjeBoks.y).toBeLessThanOrEqual(feltFoer.y + 1);
    expect(linjeBoks.y + linjeBoks.height).toBeGreaterThanOrEqual(feltFoer.y + feltFoer.height - 1);
    // Årslønsfeltet står i vinduets højre halvdel: linjen flugter med feltets højre kant og vokser mod venstre.
    expect(Math.abs((linjeBoks.x + linjeBoks.width) - (feltFoer.x + feltFoer.width))).toBeLessThanOrEqual(2);

    // Escape annullerer: værdien er uændret, og linjen er væk.
    await linje.press('End');
    await linje.pressSequentially('+1');
    await expect(felt).toHaveValue('400000+5000+1');
    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);
    await expect(felt).toHaveValue('405.000');
    await expect(felt).toBeFocused();
    await expect(felt).not.toHaveAttribute('aria-hidden');

    // Enter afslutter og går videre – samme fokusflytning som Enter i feltet.
    const linje2 = await aabnMedToKlik(felt, page);
    await linje2.press('End');
    await linje2.pressSequentially('+1');
    await linje2.press('Enter');
    await expect(formellinje(page)).toHaveCount(0);
    await expect(felt).toHaveValue('405.001');
    await expect(felt).not.toBeFocused();

    // Tab afslutter og går videre.
    const linje3 = await aabnMedToKlik(felt, page);
    await linje3.press('End');
    await linje3.pressSequentially('-1');
    await linje3.press('Tab');
    await expect(formellinje(page)).toHaveCount(0);
    await expect(felt).toHaveValue('405.000');
    await expect(felt).not.toBeFocused();

    // Et almindeligt beløb åbner som normalt i feltet.
    await setFieldValueAndSettle(felt, '400000');
    await felt.click();
    await expect(felt).toBeFocused();
    await felt.click();
    await expect(felt).toBeEditable();
    await expect(formellinje(page)).toHaveCount(0);

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('tabelcelle: ugyldig formel åbnes i linjen, klik i linjen beholder redigeringen, klik udenfor afslutter', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await login(page);
    await openPage(page, 'Renteberegning');

    // Rækkens EGET `<input>`; linjen er portaleret uden for rækken og rammes derfor ikke af opslaget. Mens linjen
    // er åben, er cellen skjult for skærmlæseren (§2.2a) – derfor `includeHidden`.
    const celle = page.locator('tbody tr').first().getByRole('textbox', { name: 'Beløb', includeHidden: true });
    // En ufuldstændig formel bevares som fejltekst (§2.2) – netop den, brugeren skal kunne se hele af.
    await setFieldValueAndSettle(celle, '1000*3+');
    await expect(celle).toHaveValue('1000*3+');
    await expect(celle).toHaveAttribute('aria-invalid', 'true');

    const linje = await aabnMedToKlik(celle, page);
    await expect(celle).toHaveValue('1000*3+');

    // Et klik inde i linjen er ikke et klik uden for cellen.
    await linje.click();
    await expect(linje).toBeFocused();
    await linje.press('End');
    await linje.pressSequentially('1');

    await page.getByText('Renteberegning', { exact: true }).first().click();
    await expect(formellinje(page)).toHaveCount(0);
    await expect(celle).toHaveValue('3.001,00');
    await expect(celle).toHaveAttribute('aria-invalid', 'false');

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('lille vindue: en lang formel holder sig inden for vinduet og ombrydes', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await page.setViewportSize({ width: 900, height: 560 });
    await login(page);
    await openPage(page, 'Renteberegning');

    const celle = page.locator('tbody tr').first().getByRole('textbox', { name: 'Beløb', includeHidden: true });
    const langFormel = Array.from({ length: 40 }, (_, i) => String(1000 + i)).join('+');
    await setFieldValueAndSettle(celle, langFormel);

    const linje = await aabnMedToKlik(celle, page);
    await expect(celle).toHaveValue(langFormel);
    const boks = await linje.locator('xpath=ancestor::*[@data-mineo-expanded-formula-editor="true"][1]').boundingBox();
    const vindue = page.viewportSize();
    expect(boks).not.toBeNull();
    expect(vindue).not.toBeNull();
    if (boks === null || vindue === null) throw new Error('Mangler geometri.');
    expect(boks.x).toBeGreaterThanOrEqual(0);
    expect(boks.x + boks.width).toBeLessThanOrEqual(vindue.width);
    expect(boks.y).toBeGreaterThanOrEqual(0);
    expect(boks.y + boks.height).toBeLessThanOrEqual(vindue.height);
    // Formlen er for lang til én linje i dette vindue og står derfor på flere linjer – hele formlen er synlig
    // eller kan rulles frem i linjen, men den er ikke klippet af vinduet.
    const celleBoks = await celle.boundingBox();
    if (celleBoks === null) throw new Error('Mangler cellens geometri.');
    expect(boks.height).toBeGreaterThan(celleBoks.height * 1.5);

    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('ombrydning: hver linje fyldes til kanten, også når formlen indeholder et minus', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await login(page);
    await openPage(page, 'Renteberegning');

    const celle = page.locator('tbody tr').first().getByRole('textbox', { name: 'Beløb', includeHidden: true });
    // Et kort led og et minus foran en lang række led: browserens almindelige ombrydning brød lige efter
    // minusset og lod resten af første linje stå tom.
    const formel = `1-${Array.from({ length: 30 }, (_, i) => String(1000 + i)).join('+')}`;
    await setFieldValueAndSettle(celle, formel);
    const linje = await aabnMedToKlik(celle, page);

    // Tekstfeltet viser ikke sine linjer; en kopi med samme bredde, skrift og ombrydning måler, hvor hvert tegn står.
    const linjer = await linje.evaluate((el: HTMLTextAreaElement) => {
      const style = getComputedStyle(el);
      const kopi = document.createElement('div');
      for (const egenskab of ['font', 'fontVariantNumeric', 'letterSpacing', 'wordBreak', 'overflowWrap', 'whiteSpace', 'paddingLeft', 'paddingRight', 'boxSizing'] as const) {
        kopi.style[egenskab] = style[egenskab];
      }
      kopi.style.width = `${el.clientWidth}px`;
      kopi.style.position = 'absolute';
      kopi.style.visibility = 'hidden';
      kopi.textContent = el.value;
      el.ownerDocument.body.appendChild(kopi);
      const tekst = kopi.firstChild as Text;
      const range = document.createRange();
      const toppe: number[] = [];
      for (let i = 0; i < el.value.length; i += 1) {
        range.setStart(tekst, i);
        range.setEnd(tekst, i + 1);
        toppe.push(Math.round(range.getBoundingClientRect().top));
      }
      kopi.remove();
      const raekker = [...new Set(toppe)];
      return raekker.map((top) => toppe.filter((t) => t === top).length);
    });
    expect(linjer.length).toBeGreaterThan(1);
    // Alle linjer undtagen den sidste har (næsten) samme antal tegn – ingen halvtom linje ved minusset.
    const fulde = linjer.slice(0, -1);
    expect(Math.max(...fulde) - Math.min(...fulde)).toBeLessThanOrEqual(2);
    expect(linjer[0]).toBeGreaterThan(10);

    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('markøren går hen over et regnetegn med ét tryk, og indtastning midt i formlen bliver stående', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await login(page);
    await openPage(page, 'Renteberegning');

    const celle = page.locator('tbody tr').first().getByRole('textbox', { name: 'Beløb', includeHidden: true });
    await setFieldValueAndSettle(celle, '10+25');
    const linje = await aabnMedToKlik(celle, page);

    // Tre tryk til højre fra starten står efter «10+» – ét tryk pr. synligt tegn.
    await linje.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
    for (let i = 0; i < 3; i += 1) await linje.press('ArrowRight');
    await linje.pressSequentially('9');
    await expect(celle).toHaveValue('10+925');

    // To tryk til venstre står før «+».
    await linje.press('ArrowLeft');
    await linje.press('ArrowLeft');
    await linje.pressSequentially('0');
    await expect(celle).toHaveValue('100+925');

    // Backspace lige efter regnetegnet sletter regnetegnet.
    await linje.press('ArrowRight');
    await linje.press('Backspace');
    await expect(celle).toHaveValue('100925');

    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('fast bredde; højden vokser under redigeringen, skrumper ikke, og tilpasses igen ved næste åbning', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await login(page);
    await openPage(page, 'Renteberegning');

    const celle = page.locator('tbody tr').first().getByRole('textbox', { name: 'Beløb', includeHidden: true });
    await setFieldValueAndSettle(celle, '1000+2000');
    const boksAf = async (linje: Locator) => {
      const boks = await linje.locator('xpath=ancestor::*[@data-mineo-expanded-formula-editor="true"][1]').boundingBox();
      if (boks === null) throw new Error('Mangler geometri.');
      return boks;
    };

    const linje = await aabnMedToKlik(celle, page);
    const aabnet = await boksAf(linje);

    // Mere tekst, der kræver flere linjer: bredden står stille, højden vokser.
    await linje.press('End');
    const tilfoejet = Array.from({ length: 30 }, (_, i) => `+${3000 + i}`).join('');
    await linje.pressSequentially(tilfoejet);
    const voksede = await boksAf(linje);
    expect(Math.abs(voksede.width - aabnet.width)).toBeLessThanOrEqual(1);
    expect(voksede.height).toBeGreaterThan(aabnet.height * 1.5);

    // Sletning til én linje igen: højden bliver stående.
    for (let i = 0; i < tilfoejet.length; i += 1) await linje.press('Backspace');
    await expect(celle).toHaveValue('1000+2000');
    const efterSletning = await boksAf(linje);
    expect(Math.abs(efterSletning.width - aabnet.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(efterSletning.height - voksede.height)).toBeLessThanOrEqual(1);

    // Næste åbning tilpasser sig indholdet igen.
    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);
    const genaabnet = await boksAf(await aabnMedToKlik(celle, page));
    expect(Math.abs(genaabnet.height - aabnet.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(genaabnet.width - aabnet.width)).toBeLessThanOrEqual(1);
    await formellinje(page).press('Escape');

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('tekstredigering: afvist tegn, klip og fortryd, Shift+pil, klik på kanten og første rettelse i en lang formel', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await login(page);
    await openPage(page, 'Renteberegning');

    const celle = page.locator('tbody tr').first().getByRole('textbox', { name: 'Beløb', includeHidden: true });
    const boksAf = (linje: Locator) => linje.locator('xpath=ancestor::*[@data-mineo-expanded-formula-editor="true"][1]');

    // Første rettelse i en allerede lang formel: markér alt og tast ét ciffer. Højden bliver stående.
    const langFormel = Array.from({ length: 20 }, (_, i) => String(1000 + i)).join('+');
    await setFieldValueAndSettle(celle, langFormel);
    let linje = await aabnMedToKlik(celle, page);
    const hoejdeFoer = (await boksAf(linje).boundingBox())?.height ?? 0;
    await linje.press('ControlOrMeta+a');
    // Et afvist tegn bevarer markeringen, så det næste ciffer erstatter HELE formlen.
    await linje.pressSequentially('a');
    await linje.pressSequentially('1');
    await expect(celle).toHaveValue('1');
    const hoejdeEfter = (await boksAf(linje).boundingBox())?.height ?? 0;
    expect(hoejdeFoer).toBeGreaterThan(60);
    expect(Math.abs(hoejdeEfter - hoejdeFoer)).toBeLessThanOrEqual(1);
    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);

    await setFieldValueAndSettle(celle, '10+200+');
    linje = await aabnMedToKlik(celle, page);

    // Klip af hele formlen kan fortrydes i linjen.
    await linje.press('ControlOrMeta+a');
    await linje.press('ControlOrMeta+x');
    await expect(celle).toHaveValue('');
    await linje.press('ControlOrMeta+z');
    await expect(celle).toHaveValue('10+200+');

    // Shift+Venstre lige efter et regnetegn mellem to led markerer regnetegnet; Backspace sletter det.
    await linje.evaluate((el: HTMLTextAreaElement) => {
      const efterPlus = el.value.indexOf('2');
      el.setSelectionRange(efterPlus, efterPlus);
    });
    await linje.press('Shift+ArrowLeft');
    await linje.press('Backspace');
    await expect(celle).toHaveValue('10200+');

    // Et klik lige inden for linjens øverste kant (midt på, uden for de runde hjørner) afslutter ikke den
    // ufærdige formel.
    const boks = await boksAf(linje).boundingBox();
    if (boks === null) throw new Error('Mangler geometri.');
    await page.mouse.click(boks.x + boks.width / 2, boks.y + 2);
    await expect(linje).toBeFocused();
    await expect(celle).toHaveValue('10200+');

    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);
    await expect(celle).toHaveValue('10+200+');

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('afvist sletning og paste bevarer markeringen; paste og tastning fortrydes hver for sig', async ({
    page,
    browserName,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await login(page);
    await openPage(page, 'Renteberegning');

    const celle = page.locator('tbody tr').first().getByRole('textbox', { name: 'Beløb', includeHidden: true });
    await setFieldValueAndSettle(celle, '1234+5678');
    let linje = await aabnMedToKlik(celle, page);

    // `+` slettet ville give otte heltalscifre i ét led: afvist, og markeringen står – næste ciffer
    // erstatter derfor markeringen (og afvises af samme grund) i stedet for at lande efter `+`.
    await linje.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(4, 5));
    await linje.press('Delete');
    await expect(celle).toHaveValue('1234+5678');
    expect(await linje.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([4, 5]);
    // Ordsletning over en markering sletter præcis markeringen og prøves derfor også før browseren.
    for (const genvej of ['Control+Delete', 'Control+Backspace']) {
      await linje.press(genvej);
      await expect(celle).toHaveValue('1234+5678');
      expect(await linje.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([4, 5]);
    }
    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);

    // En markering lavet med Shift+Venstre beholder sin retning efter en afvist ordsletning: næste Shift+Venstre
    // udvider den, så `9` erstatter `4+` og afvises. Browserens fortrydelseshistorik er urørt.
    await setFieldValueAndSettle(celle, '1234+56789');
    linje = await aabnMedToKlik(celle, page);
    await linje.press('End');
    await linje.pressSequentially('1');
    await linje.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 5));
    await linje.press('Shift+ArrowLeft');
    await linje.press('Control+Delete');
    await expect(celle).toHaveValue('1234+567891');
    await linje.press('Shift+ArrowLeft');
    await linje.pressSequentially('9');
    await expect(celle).toHaveValue('1234+567891');
    await linje.press('ControlOrMeta+z');
    await expect(celle).toHaveValue('1234+56789');

    // En ordsletning med markør, der ville give et for langt led, fortrydes igen; historikken før den består.
    // Ordgrænserne er browserens: Chromium sletter kun `+` (afvist), Firefox og WebKit `1234+` (tilladt).
    await linje.press('End');
    await linje.pressSequentially('1');
    await linje.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 5));
    await linje.press('Control+Backspace');
    if (browserName === 'chromium') {
      await expect(celle).toHaveValue('1234+567891');
      expect(await linje.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([5, 5]);
      await linje.press('ControlOrMeta+z');
      await expect(celle).toHaveValue('1234+56789');
    }
    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);

    // Et typografisk minus over det minus, der allerede står, flytter ikke et senere ciffer.
    await setFieldValueAndSettle(celle, '10000-25');
    linje = await aabnMedToKlik(celle, page);
    await linje.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 6));
    await page.keyboard.insertText('−');
    await linje.press('End');
    await linje.pressSequentially('12');
    await expect(celle).toHaveValue('10000-2512');

    // Et typografisk minus fra browserens tekstinput (i Firefox en afsluttet komposition, der ikke kan stoppes
    // først) indsættes oversat uden at bryde fortrydelseshistorikken: fortryd kan føre tilbage forbi minusset,
    // og mellemtilstanden med det uoversatte tegn ses aldrig.
    await page.keyboard.insertText('−');
    await linje.pressSequentially('2');
    await expect(celle).toHaveValue('10000-2512-2');
    // Hvordan trinene samles, er browserens (WebKit samler tastningen før og efter minusset i ét trin).
    const foerMinus = ['10000-2512', '10000-25'];
    const besoegt: string[] = [];
    for (let i = 0; i < 6 && !besoegt.some((v) => foerMinus.includes(v)); i += 1) {
      await linje.press('ControlOrMeta+z');
      besoegt.push(await celle.inputValue());
    }
    expect(besoegt.some((v) => foerMinus.includes(v))).toBe(true);
    expect(besoegt.some((v) => v.includes('−'))).toBe(false);
    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);

    await setFieldValueAndSettle(celle, '10+25');
    linje = await aabnMedToKlik(celle, page);

    // Paste fremkaldes syntetisk, og det bærer kun sin tekst i Chromium; fortrydelsens trin er desuden
    // browserens egne (WebKit samler en indsættelse med den forudgående tastning). De andre motorer måler
    // derfor den tastede pendant: et afvist tegn over hele formlen lader markeringen stå.
    if (browserName !== 'chromium') {
      await linje.press('ControlOrMeta+a');
      await linje.pressSequentially('a');
      await linje.pressSequentially('1');
      await expect(celle).toHaveValue('1');
      await linje.press('Escape');
      await expect(formellinje(page)).toHaveCount(0);
      expect(runtimeErrors).toEqual([]);
      expect(runtimeSignals).toEqual([]);
      expect(externalRequests).toEqual([]);
      return;
    }

    const indsaet = (tekst: string) => linje.evaluate((el: HTMLTextAreaElement, t: string) => {
      const data = new DataTransfer();
      data.setData('text/plain', t);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, tekst);

    // Paste af den tekst, der allerede står, flytter ikke et senere ciffer.
    await linje.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 2));
    await indsaet('10');
    await linje.press('End');
    await linje.pressSequentially('12');
    await expect(celle).toHaveValue('10+2512');
    await linje.press('ControlOrMeta+a');
    await linje.pressSequentially('10+25');

    // Et afvist paste over hele formlen lader markeringen stå, så næste ciffer erstatter den.
    await linje.press('ControlOrMeta+a');
    await indsaet('a');
    await linje.pressSequentially('1');
    await expect(celle).toHaveValue('1');

    // Tastning og paste er hver sit fortrydelsestrin.
    await linje.press('ControlOrMeta+a');
    await linje.pressSequentially('10+25');
    await linje.pressSequentially('1');
    await indsaet('2');
    await expect(celle).toHaveValue('10+2512');
    await linje.press('ControlOrMeta+z');
    await expect(celle).toHaveValue('10+251');

    // Fortryd fører markøren tilbage, hvor ændringen stod: næste ciffer lander dér.
    await linje.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 3));
    await indsaet('7');
    await expect(celle).toHaveValue('10+7251');
    await linje.press('ControlOrMeta+z');
    await expect(celle).toHaveValue('10+251');
    await linje.pressSequentially('9');
    await expect(celle).toHaveValue('10+9251');

    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('Escape efter rulning giver fokus til et synligt felt; Gem lukker også tabelcellens redigering', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await page.setViewportSize({ width: 1181, height: 620 });
    await login(page);
    await aabnEetOplysninger(page);

    const felt = aarsloenFelt(page);
    await setFieldValueAndSettle(felt, '400000+5000');
    const linje = await aabnMedToKlik(felt, page);

    // Rul feltet helt ud af syne; linjen bliver ved vinduets kant.
    await felt.evaluate((el) => {
      const container = el.closest('[data-mineo-scroll-container="true"]');
      if (container instanceof HTMLElement) container.scrollTop += el.getBoundingClientRect().bottom + 50;
    });
    await expect(felt).not.toBeInViewport();
    await expect(linje).toBeInViewport();

    await linje.press('Escape');
    await expect(formellinje(page)).toHaveCount(0);
    await expect(felt).toBeFocused();
    await expect(felt).toBeInViewport();

    // Gem afslutter cellens redigering i både feltmotoren og tabellen: næste ciffer åbner cellen igen.
    await openPage(page, 'Renteberegning');
    const celle = page.locator('tbody tr').first().getByRole('textbox', { name: 'Beløb', includeHidden: true });
    await setFieldValueAndSettle(celle, '10+25');
    const celleLinje = await aabnMedToKlik(celle, page);
    await celleLinje.press('End');
    await celleLinje.pressSequentially('1');
    // Brugeren annullerer filvælgeren; Gem har da allerede afsluttet den åbne redigering.
    await page.evaluate(() => {
      Object.defineProperty(window, 'showSaveFilePicker', {
        configurable: true,
        value: async () => { throw new DOMException('Annulleret', 'AbortError'); },
      });
    });
    await celleLinje.press('ControlOrMeta+s');
    await expect(formellinje(page)).toHaveCount(0);
    await expect(celle).toHaveValue('261,00');
    await expect(celle).toBeFocused();
    await celle.press('7');
    await expect(celle).toHaveValue('7');
    await celle.press('Escape');
    await expect(celle).toHaveValue('261,00');

    expect(runtimeErrors).toEqual([]);
    // Firefox advarer, når en flydende boks følger en rulning (Poppers placering). Rulningen er testens egen.
    expect(runtimeSignals.filter((signal) => !signal.includes('scroll-linked positioning effect'))).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
});
