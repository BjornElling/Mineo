// @vitest-environment jsdom
import * as React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button, ThemeProvider, createTheme } from '@mui/material';
import ConfirmationDialog from '../../../components/ui/ConfirmationDialog';

const renderDialog = (props: React.ComponentProps<typeof ConfirmationDialog>) => {
  const theme = createTheme();
  return render(
    <ThemeProvider theme={theme}>
      <ConfirmationDialog {...props} />
    </ThemeProvider>
  );
};

describe('ConfirmationDialog', () => {
  it('flytter fokus ind i dialogen og holder Tab-sekvensen intern', async () => {
    const user = userEvent.setup();
    renderDialog({
      open: true,
      title: 'Bekræft handling',
      message: 'Besked',
      onCancel: vi.fn(),
      onConfirm: vi.fn(),
    });

    const dialog = screen.getByRole('dialog');
    const cancelButton = within(dialog).getByRole('button', { name: 'Annuller' });
    const confirmButton = within(dialog).getByRole('button', { name: 'Ja' });

    await waitFor(() => expect(cancelButton).toHaveFocus());
    await user.tab();
    expect(confirmButton).toHaveFocus();
    await user.tab();
    expect(cancelButton).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirmButton).toHaveFocus();
  });

  it('inkluderer ekstra actions i den interne Tab-sekvens', async () => {
    const user = userEvent.setup();
    renderDialog({
      open: true,
      title: 'Bekræft handling',
      message: 'Besked',
      onCancel: vi.fn(),
      onConfirm: vi.fn(),
      extraActions: <Button>Flere oplysninger</Button>,
    });

    const dialog = screen.getByRole('dialog');
    const cancelButton = within(dialog).getByRole('button', { name: 'Annuller' });
    const extraButton = within(dialog).getByRole('button', { name: 'Flere oplysninger' });
    const confirmButton = within(dialog).getByRole('button', { name: 'Ja' });

    await waitFor(() => expect(cancelButton).toHaveFocus());
    await user.tab();
    expect(extraButton).toHaveFocus();
    await user.tab();
    expect(confirmButton).toHaveFocus();
    await user.tab();
    expect(cancelButton).toHaveFocus();
  });

  it('lukker ved Escape gennem annuller-callbacken', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const Host = () => {
      const [open, setOpen] = React.useState(true);
      return (
        <ConfirmationDialog
          open={open}
          title="Bekræft handling"
          message="Besked"
          onCancel={() => {
            onCancel();
            setOpen(false);
          }}
          onConfirm={vi.fn()}
        />
      );
    };
    // Den virkelige vært lukker dialogen ved annullering; en permanent open=true lader
    // historikkens efterfølgende popstate ramme samme allerede annullerede dialog igen.
    render(<ThemeProvider theme={createTheme()}><Host /></ThemeProvider>);

    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuller' })).toHaveFocus());
    await user.keyboard('{Escape}');

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('gendanner fokus til et aktivt felt efter annullering', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    let aabn = (): void => undefined;
    // Værten lukker dialogen i selve annulleringen som i programmet. Stod den åben, ville tilbage-trinnets
    // `popstate` ramme den annullerede dialog og kalde `onCancel` igen, afhængigt af hvornår det nåede frem.
    const Host = () => {
      const [open, setOpen] = React.useState(false);
      aabn = () => setOpen(true);
      return (
        <ConfirmationDialog
          open={open}
          title="Bekræft handling"
          message="Besked"
          onCancel={() => {
            onCancel();
            setOpen(false);
          }}
          onConfirm={vi.fn()}
        />
      );
    };
    const view = render(<ThemeProvider theme={createTheme()}><Host /></ThemeProvider>);
    const field = document.createElement('input');
    field.setAttribute('aria-label', 'Aktivt felt');
    view.container.append(field);
    field.focus();

    React.act(() => aabn());

    const dialog = screen.getByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Annuller' })).toHaveFocus());
    await user.click(within(dialog).getByRole('button', { name: 'Annuller' }));

    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Aktivt felt' })).toHaveFocus());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('gendanner fokus til restoreFocusTo, når intet element var aktivt ved åbningen', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    // WebKit fokuserer ikke en `<button>` ved klik. Dialogen har derfor intet `activeElement` at
    // huske, og uden den eksplicitte reference ville fokus lande på sidens FØRSTE fokusbare knap.
    const view = renderDialog({
      open: false,
      title: 'Bekræft handling',
      message: 'Besked',
      onCancel,
      onConfirm: vi.fn(),
    });

    const firstButton = document.createElement('button');
    firstButton.textContent = 'Første knap på siden';
    const opener = document.createElement('button');
    opener.textContent = 'Åbnende kontrol';
    view.container.append(firstButton, opener);

    const openerRef: React.RefObject<HTMLElement | null> = { current: opener };
    // Ingen `.focus()` her: det ER hele pointen – klikket efterlod intet aktivt element.
    expect(document.activeElement).toBe(document.body);

    const renderWithOpen = (open: boolean) => view.rerender(
      <ThemeProvider theme={createTheme()}>
        <ConfirmationDialog
          open={open}
          title="Bekræft handling"
          message="Besked"
          onCancel={onCancel}
          onConfirm={vi.fn()}
          restoreFocusTo={openerRef}
        />
      </ThemeProvider>
    );

    renderWithOpen(true);
    const dialog = screen.getByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Annuller' })).toHaveFocus());
    await user.click(within(dialog).getByRole('button', { name: 'Annuller' }));

    renderWithOpen(false);

    await waitFor(() => expect(opener).toHaveFocus());
    expect(firstButton).not.toHaveFocus();
  });

  /**
   * `restoreFocusTo` skal vinde over det element, der tilfældigvis var aktivt ved åbningen – ikke kun
   * når intet var aktivt (testen ovenfor).
   *
   * Sagen er ægte: sidemenuens `Slet alt` kalder `preventDefault()` i `onMouseDown` for at bevare
   * felt-fokus, så et felt ER aktivt, når dialogen åbner. MUI genopretter som standard SELV fokus til
   * netop det element ved unmount, og fordi dens genoprettelse kører sidst, overskrev den vores. Fokus
   * endte derfor på det felt, brugeren stod i (bekræftet i alle fire browsere: `Fødselsdato`), i strid
   * med kontraktens målprioritet. `disableRestoreFocus` på `Dialog` er det, der lukker den
   * konkurrerende vej – fjernes den, fejler denne test.
   */
  it('gendanner fokus til restoreFocusTo FREM FOR det felt, der var aktivt ved åbningen', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const view = renderDialog({
      open: false,
      title: 'Bekræft handling',
      message: 'Besked',
      onCancel,
      onConfirm: vi.fn(),
    });

    const field = document.createElement('input');
    field.setAttribute('aria-label', 'Feltet brugeren stod i');
    const opener = document.createElement('button');
    opener.textContent = 'Åbnende kontrol';
    view.container.append(field, opener);

    const openerRef: React.RefObject<HTMLElement | null> = { current: opener };
    // Feltet ER aktivt, da dialogen åbner – præcis som når triggeren undertrykker sit eget fokus.
    field.focus();
    expect(field).toHaveFocus();

    const renderWithOpen = (open: boolean) => view.rerender(
      <ThemeProvider theme={createTheme()}>
        <ConfirmationDialog
          open={open}
          title="Bekræft handling"
          message="Besked"
          onCancel={onCancel}
          onConfirm={vi.fn()}
          restoreFocusTo={openerRef}
        />
      </ThemeProvider>
    );

    renderWithOpen(true);
    const dialog = screen.getByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Annuller' })).toHaveFocus());
    await user.click(within(dialog).getByRole('button', { name: 'Annuller' }));

    renderWithOpen(false);

    await waitFor(() => expect(opener).toHaveFocus());
    expect(field).not.toHaveFocus();
  });

  it('giver bekræft-knappen fokus, når annuller er skjult', async () => {
    renderDialog({
      open: true,
      title: 'Bekræft handling',
      message: 'Besked',
      hideCancelButton: true,
      onConfirm: vi.fn(),
    });

    const dialog = screen.getByRole('dialog');
    const confirmButton = within(dialog).getByRole('button', { name: 'Ja' });
    expect(within(dialog).queryByRole('button', { name: 'Annuller' })).toBeNull();
    await waitFor(() => expect(confirmButton).toHaveFocus());
  });

  it('starter ikke bekræftelsen to gange ved dobbeltklik', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderDialog({
      open: true,
      title: 'Bekræft handling',
      message: 'Besked',
      onConfirm,
      onCancel: vi.fn(),
    });

    const confirmButton = within(screen.getByRole('dialog')).getByRole('button', { name: 'Ja' });
    await user.click(confirmButton);
    await user.click(confirmButton);

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('frigiver næste selvstændige bekræftelse, når dialogen skifter confirmationKey mens den er åben', async () => {
    const user = userEvent.setup();
    const firstConfirm = vi.fn();
    const secondConfirm = vi.fn();
    const view = renderDialog({
      open: true,
      confirmationKey: 'preflight',
      title: 'Første bekræftelse',
      message: 'Besked',
      onConfirm: firstConfirm,
      onCancel: vi.fn(),
    });

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ja' }));
    expect(firstConfirm).toHaveBeenCalledTimes(1);

    view.rerender(
      <ThemeProvider theme={createTheme()}>
        <ConfirmationDialog
          open
          confirmationKey="overskriv"
          title="Anden bekræftelse"
          message="Besked"
          onConfirm={secondConfirm}
          onCancel={vi.fn()}
        />
      </ThemeProvider>
    );

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ja' }));
    expect(secondConfirm).toHaveBeenCalledTimes(1);
  });

  it('frigiver bekræftelsen, når handlingen melder fejl uden at lukke dialogen', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(() => false);
    renderDialog({
      open: true,
      title: 'Bekræft handling',
      message: 'Besked',
      onConfirm,
      onCancel: vi.fn(),
    });

    const confirmButton = within(screen.getByRole('dialog')).getByRole('button', { name: 'Ja' });
    await user.click(confirmButton);
    await user.click(confirmButton);

    // Offentlige ydelser holder dialogen åben ved intern transaktionsfejl. Den skal kunne prøves igen.
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });
});
