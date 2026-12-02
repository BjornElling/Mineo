// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material';
import DefaultDirectoryRow from '../../../../components/pages/indstillinger/DefaultDirectoryRow';
import { AppSettingsProvider } from '../../../../contexts/AppSettingsContext';
import { DEFAULT_APP_SETTINGS } from '../../../../settings/appSettingsSchema';
import { LOCAL_STORAGE_KEY, writeLocalStorage } from '../../../../settings/appSettingsStorage';
import {
  DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME,
  resolveDefaultDirectoryLocation,
} from '../../../../utils/file/defaultDirectoryLocation';

/**
 * Standardplacerings-rækken.
 *
 * Det, der måles her, er den fejl, en opdeling af rækkens to halvdele ville give: navnet kommer fra
 * IndexedDB-metadata, mens kursivering og «Nulstil» kommer fra `settings.defaultDirectoryHandleId` i
 * localStorage. De to lagre kan ryddes hver for sig, så en opdelt række kunne vise standardens navn
 * stylet som et intakt brugervalg. `utilgaengelig` er netop den tilstand.
 */

const getDirectoryDisplayInfoMock = vi.fn();
const saveDefaultDirectoryHandleMock = vi.fn();
const deleteDefaultDirectoryHandleMock = vi.fn();

vi.mock('../../../../utils/fileHandleStorage', () => ({
  getDirectoryDisplayInfo: (...args: unknown[]) => getDirectoryDisplayInfoMock(...args),
  saveDefaultDirectoryHandle: (...args: unknown[]) => saveDefaultDirectoryHandleMock(...args),
  deleteDefaultDirectoryHandle: (...args: unknown[]) => deleteDefaultDirectoryHandleMock(...args),
}));

const renderRow = (defaultDirectoryHandleId: string | undefined) => {
  writeLocalStorage(
    LOCAL_STORAGE_KEY,
    JSON.stringify({ ...DEFAULT_APP_SETTINGS, defaultDirectoryHandleId })
  );
  return render(
    <ThemeProvider theme={createTheme()}>
      <AppSettingsProvider>
        <DefaultDirectoryRow />
      </AppSettingsProvider>
    </ThemeProvider>
  );
};

/** Elementet der viser placeringens navn – slås op på selve det viste navn. */
const navnElement = (visetNavn: string): HTMLElement => screen.getByText(visetNavn);

beforeEach(() => {
  vi.clearAllMocks();
  deleteDefaultDirectoryHandleMock.mockResolvedValue(true);
});

describe('DefaultDirectoryRow – navn og udseende har én kilde', () => {
  it('uden valgt mappe vises standardnavnet i kursiv og uden Nulstil', async () => {
    renderRow(undefined);

    await waitFor(() => {
      expect(screen.getByText(DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME)).toBeInTheDocument();
    });
    expect(navnElement(DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME)).toHaveStyle({ fontStyle: 'italic' });
    expect(screen.queryByText('Nulstil')).not.toBeInTheDocument();
    // Passiv observatør: en visning må aldrig gå i storet, når settings intet valg bærer.
    expect(getDirectoryDisplayInfoMock).not.toHaveBeenCalled();
  });

  it('med en registreret mappe vises mappens navn ikke-kursivt og med Nulstil', async () => {
    getDirectoryDisplayInfoMock.mockResolvedValue({
      id: 'dir-1',
      displayName: 'Sager',
      savedAt: 0,
      source: 'user',
    });
    renderRow('dir-1');

    await waitFor(() => expect(screen.getByText('Sager')).toBeInTheDocument());
    expect(navnElement('Sager')).toHaveStyle({ fontStyle: 'normal' });
    expect(screen.getByText('Nulstil')).toBeInTheDocument();
  });

  /**
   * KERNEN. Id'et overlevede sin registrering (IndexedDB ryddet, localStorage ikke). Før havde
   * rækken to kilder, så den viste standardens NAVN med brugervalgets UDSEENDE – en påstand om en
   * valgt mappe, gem-vejen samtidig ikke kunne indfri.
   */
  it('overlever id\'et sin registrering, vises standarden som standard – men Nulstil bevares', async () => {
    getDirectoryDisplayInfoMock.mockResolvedValue(null);
    renderRow('dir-forsvundet');

    await waitFor(() => {
      expect(screen.getByText(DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME)).toBeInTheDocument();
    });
    // Navn OG udseende siger nu det samme: filer havner på skrivebordet.
    expect(navnElement(DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME)).toHaveStyle({ fontStyle: 'italic' });
    // Men det døde valg skal kunne ryddes, så linket bliver.
    expect(screen.getByText('Nulstil')).toBeInTheDocument();
  });
});

describe('DefaultDirectoryRow – handlinger', () => {
  it('viser mappevalg inaktivt med en forklaring i browsere uden understøttelse', async () => {
    renderRow(undefined);
    const button = screen.getByRole('button', { name: 'Vælg mappe' });
    expect(button).toBeDisabled();
    const wrapper = button.parentElement;
    if (!wrapper) throw new Error('Mappeknappen mangler sin tooltip-wrapper');
    await userEvent.setup().hover(wrapper);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Denne browser understøtter ikke valg af en fast mappe til gemte filer.',
    );
  });

  it('Nulstil sletter registreringen og rydder settings-id\'et', async () => {
    const user = userEvent.setup();
    getDirectoryDisplayInfoMock.mockResolvedValue({
      id: 'dir-1',
      displayName: 'Sager',
      savedAt: 0,
      source: 'user',
    });
    renderRow('dir-1');

    await waitFor(() => expect(screen.getByText('Sager')).toBeInTheDocument());
    const resetButton = screen.getByRole('button', { name: 'Nulstil til skrivebord' });
    expect(resetButton).toHaveAttribute('data-mineo-focusable-button', 'true');
    await user.click(resetButton);

    expect(deleteDefaultDirectoryHandleMock).toHaveBeenCalledTimes(1);
    // Settings-id'et er ryddet ⇒ rækken falder tilbage til standarden uden Nulstil.
    await waitFor(() => {
      expect(screen.getByText(DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME)).toBeInTheDocument();
    });
    expect(screen.queryByText('Nulstil')).not.toBeInTheDocument();
  });

  /**
   * Fejler sletningen, ville et BEVARET id efterlade rækken i `utilgaengelig` uden vej ud:
   * Nulstil var netop den vej. Derfor ryddes settings uanset udfaldet.
   */
  it('Nulstil rydder settings-id\'et også når sletningen fejler', async () => {
    const user = userEvent.setup();
    getDirectoryDisplayInfoMock.mockResolvedValue({
      id: 'dir-1',
      displayName: 'Sager',
      savedAt: 0,
      source: 'user',
    });
    deleteDefaultDirectoryHandleMock.mockResolvedValue(false);
    renderRow('dir-1');

    await waitFor(() => expect(screen.getByText('Sager')).toBeInTheDocument());
    await user.click(screen.getByText('Nulstil'));

    await waitFor(() => {
      expect(screen.getByText(DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME)).toBeInTheDocument();
    });
    expect(screen.queryByText('Nulstil')).not.toBeInTheDocument();
  });

  /**
   * Mislykkes SKRIVNINGEN af registreringen (`null`-id), må rækken ikke påstå et gemt valg. Sættes
   * navnet optimistisk fra `directoryHandle.name` UDEN at se på returværdien, vises «Sager» som
   * valgt mappe, selv når intet er registreret.
   */
  it('viser ikke et valg når registreringen ikke kunne gemmes', async () => {
    const user = userEvent.setup();
    const directoryHandle = { name: 'Sager' } as unknown as FileSystemDirectoryHandle;
    saveDefaultDirectoryHandleMock.mockResolvedValue(null);
    vi.stubGlobal('showDirectoryPicker', vi.fn(async () => directoryHandle));
    renderRow(undefined);

    await waitFor(() => {
      expect(screen.getByText(DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button'));

    await waitFor(() => expect(saveDefaultDirectoryHandleMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Sager')).not.toBeInTheDocument();
    expect(screen.getByText(DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('bevarer et tidligere valg, hvis et nyt mappevalg ikke kan registreres', async () => {
    const user = userEvent.setup();
    const newHandle = { name: 'Ny mappe' } as unknown as FileSystemDirectoryHandle;
    getDirectoryDisplayInfoMock.mockResolvedValue({
      id: 'dir-gammel',
      displayName: 'Gammel mappe',
      savedAt: 0,
      source: 'user',
    });
    saveDefaultDirectoryHandleMock.mockResolvedValue(null);
    vi.stubGlobal('showDirectoryPicker', vi.fn(async () => newHandle));
    renderRow('dir-gammel');

    await waitFor(() => expect(screen.getByText('Gammel mappe')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Vælg mappe' }));

    expect(saveDefaultDirectoryHandleMock).toHaveBeenCalledWith(newHandle);
    expect(screen.getByText('Gammel mappe')).toBeInTheDocument();
    expect(screen.queryByText('Ny mappe')).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  /**
   * Annullering og browserens afvisning af mappevælgeren er normale udfald, ikke kodefejl
   * (`error-contract.md`): et tidligere valg står uændret, og intet når den tekniske fejlalarm, som
   * devtools-monitoren fodrer fra `console.warn`/`console.error`.
   */
  it.each(['AbortError', 'NotAllowedError', 'SecurityError'])(
    'bevarer det tidligere valg uden teknisk advarsel, når mappevælgeren ender med %s',
    async (errorName) => {
      const user = userEvent.setup();
      const warn = vi.spyOn(console, 'warn');
      const error = vi.spyOn(console, 'error');
      getDirectoryDisplayInfoMock.mockResolvedValue({
        id: 'dir-gammel',
        displayName: 'Gammel mappe',
        savedAt: 0,
        source: 'user',
      });
      const picker = vi.fn(async () => { throw new DOMException('afvist', errorName); });
      vi.stubGlobal('showDirectoryPicker', picker);
      renderRow('dir-gammel');

      await waitFor(() => expect(screen.getByText('Gammel mappe')).toBeInTheDocument());
      await user.click(screen.getByRole('button', { name: 'Vælg mappe' }));

      await waitFor(() => expect(picker).toHaveBeenCalledTimes(1));
      expect(saveDefaultDirectoryHandleMock).not.toHaveBeenCalled();
      expect(screen.getByText('Gammel mappe')).toBeInTheDocument();
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      warn.mockRestore();
      error.mockRestore();
      vi.unstubAllGlobals();
    }
  );
});

/**
 * Mappevalget var kun klikbart: knappen bar ikke Container'ens opt-in-markør, så den lå uden for
 * feltsekvensen og kunne ikke nås med Tab. Aktivering med Enter/mellemrum måles på selve
 * handlingen – ikke på attributten – så testen ville fange en senere ændring til fx et <span>,
 * der beholdt markøren men mistede den native knapadfærd.
 */
describe('DefaultDirectoryRow – «Vælg mappe» er tastaturtilgængelig', () => {
  const renderMedMappevaelger = async () => {
    const directoryHandle = { name: 'Sager' } as unknown as FileSystemDirectoryHandle;
    const showDirectoryPicker = vi.fn(async () => directoryHandle);
    saveDefaultDirectoryHandleMock.mockResolvedValue('dir-1');
    vi.stubGlobal('showDirectoryPicker', showDirectoryPicker);
    renderRow(undefined);
    await waitFor(() => {
      expect(screen.getByText(DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME)).toBeInTheDocument();
    });
    return { showDirectoryPicker, knap: screen.getByRole('button', { name: 'Vælg mappe' }) };
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('knappen indgår i Container-feltsekvensen og kan fokuseres med Tab', async () => {
    const user = userEvent.setup();
    const { knap } = await renderMedMappevaelger();

    // Selve opt-in'et: uden markøren udelader CONTAINER_FOCUSABLE_SELECTOR knappen.
    expect(knap.tagName).toBe('BUTTON');
    expect(knap).toHaveAttribute('data-mineo-focusable-button', 'true');

    await user.tab();
    expect(knap).toHaveFocus();
  });

  it('Enter på den fokuserede knap åbner mappevælgeren', async () => {
    const user = userEvent.setup();
    const { showDirectoryPicker, knap } = await renderMedMappevaelger();

    act(() => knap.focus());
    await user.keyboard('{Enter}');

    await waitFor(() => expect(showDirectoryPicker).toHaveBeenCalledTimes(1));
  });

  it('mellemrum på den fokuserede knap åbner mappevælgeren', async () => {
    const user = userEvent.setup();
    const { showDirectoryPicker, knap } = await renderMedMappevaelger();

    act(() => knap.focus());
    await user.keyboard('[Space]');

    await waitFor(() => expect(showDirectoryPicker).toHaveBeenCalledTimes(1));
  });
});

describe('resolveDefaultDirectoryLocation – de tre tilstande', () => {
  it('uden id: standard, uden opslag i storet', async () => {
    const result = await resolveDefaultDirectoryLocation(undefined);
    expect(result).toEqual({ kind: 'standard', displayName: DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME });
    expect(getDirectoryDisplayInfoMock).not.toHaveBeenCalled();
  });

  it('med id og metadata: valgt, med mappens eget navn', async () => {
    getDirectoryDisplayInfoMock.mockResolvedValue({
      id: 'dir-1',
      displayName: 'Arkiv',
      savedAt: 0,
      source: 'user',
    });
    expect(await resolveDefaultDirectoryLocation('dir-1')).toEqual({
      kind: 'valgt',
      displayName: 'Arkiv',
    });
  });

  it('med id uden metadata: utilgaengelig, med standardens navn', async () => {
    getDirectoryDisplayInfoMock.mockResolvedValue(null);
    expect(await resolveDefaultDirectoryLocation('dir-1')).toEqual({
      kind: 'utilgaengelig',
      displayName: DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME,
    });
  });

  it('med et andet metadata-id end settings-id: utilgaengelig, ikke den forkerte mappe', async () => {
    getDirectoryDisplayInfoMock.mockResolvedValue({
      id: 'dir-anden',
      displayName: 'Forkert mappe',
      savedAt: 0,
      source: 'user',
    });

    await expect(resolveDefaultDirectoryLocation('dir-aktuel')).resolves.toEqual({
      kind: 'utilgaengelig',
      displayName: DEFAULT_DIRECTORY_FALLBACK_DISPLAY_NAME,
    });
  });
});
