// @vitest-environment jsdom
/// <reference types="vitest/globals" />
import React from 'react';
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog } from '@mui/material';
import StyledDropdown from '../../../components/inputs/StyledDropdown';

type DemoValue = 'A' | 'B' | 'C';

const ControlledDropdown = ({
  initialValue = 'A',
  onClose,
}: {
  initialValue?: DemoValue;
  onClose?: () => void;
}) => {
  const [value, setValue] = React.useState<DemoValue>(initialValue);
  return (
    <>
      <StyledDropdown<DemoValue>
        ariaLabel="Valg"
        allowEmpty={false}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onClose={onClose}
        placeholder="Vælg"
      >
        <MenuOption value="A">Alfa</MenuOption>
        <StyledDropdown.Divider />
        <MenuOption value="B">Beta</MenuOption>
        <MenuOption value="C">Charlie</MenuOption>
      </StyledDropdown>
      <button type="button">Næste felt</button>
    </>
  );
};

const MenuOption = <T extends string | number>({ children }: { value: T; disabled?: boolean; children: React.ReactNode }) => <>{children}</>;

describe('StyledDropdown', () => {
  it('skjuler hverken feltet eller siden for skærmlæsere, mens menuen er åben', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ControlledDropdown />);
    const bodyChildren = document.body.childElementCount;

    const input = screen.getByRole('combobox');
    await user.click(input);

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(input.closest('[aria-hidden="true"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Næste felt' })).toBeInTheDocument();

    unmount();
    expect(document.body.childElementCount).toBeLessThanOrEqual(bodyChildren);
  });

  it('holder menuen læsbar for skærmlæsere inde i en dialog', async () => {
    const user = userEvent.setup();
    render(<Dialog open><ControlledDropdown /></Dialog>);

    const input = screen.getByRole('combobox');
    await user.click(input);

    // `getByRole` finder kun elementer, der ikke er skjult for skærmlæsere.
    expect(screen.getByRole('option', { name: 'Beta' })).toBeInTheDocument();
    expect(input.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('lukker ikke på blur til element inde i listbox', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown />);

    const input = screen.getByRole('combobox');
    await user.click(input);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    const betaOption = screen.getByRole('option', { name: 'Beta' });
    fireEvent.blur(input, { relatedTarget: betaOption });

    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('lukker på blur til element udenfor', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown />);

    const input = screen.getByRole('combobox');
    await user.click(input);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    const outsideButton = screen.getByText('Næste felt');
    fireEvent.blur(input, { relatedTarget: outsideButton });

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('klik udenfor lukker kun én gang', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<ControlledDropdown onClose={onClose} />);

    const input = screen.getByRole('combobox');
    await user.click(input);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    fireEvent.blur(input, { relatedTarget: document.body });

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(input).toHaveFocus();
  });

  it('Tab når open lukker popover og flytter fokus videre', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown />);

    const input = screen.getByRole('combobox');
    await user.click(input);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    act(() => input.focus());
    await user.keyboard('{Tab}');

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Næste felt' })).toHaveFocus();
  });

  it('Escape lukker popover uden at ændre værdi eller udsende valg', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const Wrapper = () => {
      const [value, setValue] = React.useState<DemoValue>('A');
      return (
        <StyledDropdown<DemoValue>
          ariaLabel="Valg"
          allowEmpty={false}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setValue(e.target.value);
          }}
          placeholder="Vælg"
        >
          <MenuOption value="A">Alfa</MenuOption>
          <MenuOption value="B">Beta</MenuOption>
        </StyledDropdown>
      );
    };
    render(<Wrapper />);

    const input = screen.getByRole('combobox') as HTMLInputElement;
    await user.click(input);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    // Naviger til en anden option for at bevise at Escape forkaster den uden at committe.
    await user.keyboard('{ArrowDown}');

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('Alfa');
    expect(input).toHaveFocus();
  });

  it('Arrow navigation skipper divider', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown />);

    const input = screen.getByRole('combobox');
    await user.click(input);
    act(() => input.focus());

    await user.keyboard('{ArrowDown}');

    const activeDescendant = input.getAttribute('aria-activedescendant');
    expect(activeDescendant).toBeTruthy();
    expect(activeDescendant).toMatch(/-option-2$/);
  });

  it('ArrowDown åbner ikke dropdown når den er lukket', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown />);

    const input = screen.getByRole('combobox');
    act(() => input.focus());

    await user.keyboard('{ArrowDown}');

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('typeahead hopper over divider og vælger option efter Enter', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown />);

    const input = screen.getByRole('combobox');
    await user.click(input);
    act(() => input.focus());

    await user.keyboard('b');
    expect(input.getAttribute('aria-activedescendant')).toMatch(/-option-2$/);

    await user.keyboard('{Enter}');
    expect((input as HTMLInputElement).value).toBe('Beta');
  });

  it('lukket typeahead starter med første match og cirkulerer ved gentagelse', async () => {
    const user = userEvent.setup();
    const Wrapper = () => {
      const [value, setValue] = React.useState<'fleks' | 'ferie'>('ferie');
      return (
        <StyledDropdown ariaLabel="Valg" value={value} allowEmpty={false} onChange={(event) => setValue(event.target.value)}>
          <MenuOption value="fleks">Flekstilskud</MenuOption>
          <MenuOption value="ferie">Feriepenge</MenuOption>
        </StyledDropdown>
      );
    };
    render(<Wrapper />);

    const input = screen.getByRole('combobox');
    // `fireEvent` leverer den fokushændelse, mens den eksplicitte focus holder JSDOMs
    // `activeElement` korrekt til keyboard-eventet.
    fireEvent.focus(input);
    act(() => input.focus());

    await user.keyboard('f');
    expect(input).toHaveValue('Flekstilskud');

    await user.keyboard('f');
    expect(input).toHaveValue('Feriepenge');

    await user.keyboard('f');
    expect(input).toHaveValue('Flekstilskud');

    act(() => input.blur());
    act(() => input.focus());
    await user.keyboard('f');
    expect(input).toHaveValue('Flekstilskud');

    await user.keyboard('x');
    await user.keyboard('f');
    expect(input).toHaveValue('Flekstilskud');
  });

  it('fører disabled-optioner igennem til menuen og springer dem over ved typeahead', async () => {
    const user = userEvent.setup();
    render(
      <StyledDropdown ariaLabel="Valg" value="aktiv" allowEmpty={false}>
        <MenuOption value="aktiv">Aktiv</MenuOption>
        <MenuOption value="blokeret" disabled>Blokeret</MenuOption>
      </StyledDropdown>
    );

    const input = screen.getByRole('combobox');
    act(() => input.focus());
    await user.keyboard('b');
    expect(input).toHaveValue('Aktiv');

    await user.click(input);
    expect(screen.getByRole('option', { name: 'Blokeret' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('viser en deaktiveret options egen tekst trods getOptionLabel og lader den aldrig vælge noget', async () => {
    // Overenskomstvælgerens «ingen match»-linje: et valgfrit felt med getOptionLabel, hvor den eneste option er
    // deaktiveret, og den gemte værdi ikke længere står blandt options. Linjen skal kunne LÆSES (getOptionLabel-grenen
    // må ikke vise den tomme typeahead-label i stedet), men hverken klik, piletaster, Enter,
    // typeahead eller paste må committe den – og den gemte værdi skal stå urørt.
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <StyledDropdown<string>
        ariaLabel="Overenskomst"
        value="gemt-id"
        placeholder="Vælg..."
        onChange={onChange}
        getOptionLabel={(id) => `Etiket for ${id}`}
      >
        <MenuOption value="__ingen__" disabled>Ingen match</MenuOption>
      </StyledDropdown>
    );

    const input = screen.getByRole('combobox');
    expect(input).toHaveValue('Etiket for gemt-id');
    await user.click(input);
    const note = screen.getByRole('option', { name: 'Ingen match' });
    expect(note).toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(note);
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{ArrowDown}');
    expect(input).not.toHaveAttribute('aria-activedescendant', note.id);
    await user.keyboard('i');
    await user.keyboard('{Escape}');
    act(() => input.focus());
    await user.keyboard('i');
    fireEvent.paste(input, { clipboardData: { getData: () => 'Ingen match' } });

    expect(onChange.mock.calls.some(([event]) => (event as { target: { value: unknown } }).target.value === '__ingen__'))
      .toBe(false);
    expect(input).toHaveValue('Etiket for gemt-id');
  });

  it('kaster i DEV når allowEmpty=false og value=undefined', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => {
      render(
      <StyledDropdown ariaLabel="Valg" allowEmpty={false} value={undefined as never}>
          <MenuOption value="A">Alfa</MenuOption>
        </StyledDropdown>
      );
    }).toThrow('Ugyldig konfiguration: value mangler (allowEmpty=false)');

    errSpy.mockRestore();
  });

  it('viser placeholder for en valgfri værdi som ikke findes blandt options', () => {
    render(
      <StyledDropdown<DemoValue> ariaLabel="Valg" value={'ukendt' as DemoValue} placeholder="Vælg">
        <MenuOption value="A">Alfa</MenuOption>
        <MenuOption value="B">Beta</MenuOption>
      </StyledDropdown>
    );

    expect(screen.getByRole('combobox')).toHaveValue('');
  });

  it('committer ikke den første option når en stale værdi åbnes og Enter trykkes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <StyledDropdown<DemoValue>
        ariaLabel="Valg"
        value={'ukendt' as DemoValue}
        placeholder="Vælg"
        onChange={onChange}
      >
        <MenuOption value="A">Alfa</MenuOption>
        <MenuOption value="B">Beta</MenuOption>
      </StyledDropdown>
    );

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.keyboard('{Enter}');

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('kopierer den viste label ved copy-genvej', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown initialValue="B" />);

    const input = screen.getByRole('combobox');
    await user.click(input);

    const clipboardData = {
      setData: vi.fn(),
    };
    const copyEvent = createEvent.copy(input);
    Object.defineProperty(copyEvent, 'clipboardData', { value: clipboardData });

    fireEvent(input, copyEvent);

    expect(clipboardData.setData).toHaveBeenCalledWith('text/plain', 'Beta');
    expect(copyEvent.defaultPrevented).toBe(true);
  });

  it('vælger matching option ved paste af præcis label', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown initialValue="A" />);

    const input = screen.getByRole('combobox');
    await user.click(input);
    expect((input as HTMLInputElement).value).toBe('Alfa');

    act(() => input.focus());
    await user.paste('Charlie');

    expect((input as HTMLInputElement).value).toBe('Charlie');
  });

  it('ignorerer paste når label ikke matcher en option efter normalisering', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown initialValue="A" />);

    const input = screen.getByRole('combobox');
    await user.click(input);

    act(() => input.focus());
    await user.paste('charlies');

    expect((input as HTMLInputElement).value).toBe('Alfa');
  });

  it('matcher paste case-insensitivt og ignorerer ydre/mellemste whitespace', async () => {
    const user = userEvent.setup();
    render(<ControlledDropdown initialValue="A" />);

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.paste('  cHaRlie\n ');

    expect(input).toHaveValue('Charlie');
  });

  it('behandler tomt paste som no-op og vælger ikke tom-rækken', async () => {
    const user = userEvent.setup();
    const Wrapper = () => {
      const [value, setValue] = React.useState<DemoValue | undefined>('A');
      return (
        <StyledDropdown<DemoValue>
          ariaLabel="Valg"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Vælg"
        >
          <MenuOption value="A">Alfa</MenuOption>
          <MenuOption value="B">Beta</MenuOption>
        </StyledDropdown>
      );
    };
    render(<Wrapper />);

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.paste(' \n\t ');

    expect(input).toHaveValue('Alfa');
  });

  it('søger på overenskomstens nummer og vælger først i en lukket liste, når cifrene passer på én', async () => {
    const user = userEvent.setup();
    const valgt = vi.fn();
    const Wrapper = () => {
      const [value, setValue] = React.useState<'laerer' | 'sosu' | 'sygeplejerske'>('laerer');
      return (
        <StyledDropdown
          ariaLabel="Overenskomst"
          value={value}
          allowEmpty={false}
          onChange={(event) => { valgt(event.target.value); setValue(event.target.value); }}
        >
          <MenuOption value="laerer">Læreroverenskomsten, 50.01 (LC / KL)</MenuOption>
          <MenuOption value="sygeplejerske">Sygeplejerskeoverenskomsten m.fl., 70.01 (DSR / KL)</MenuOption>
          <MenuOption value="sosu">SOSU-overenskomsten, 73.01 (FOA / KL)</MenuOption>
        </StyledDropdown>
      );
    };
    render(<Wrapper />);
    const input = screen.getByRole('combobox');
    act(() => input.focus());

    await user.keyboard('7');
    expect(input).toHaveValue('Læreroverenskomsten, 50.01 (LC / KL)');
    await user.keyboard('3');
    expect(input).toHaveValue('SOSU-overenskomsten, 73.01 (FOA / KL)');
    // Resten af nummeret er samme valg og udsendes ikke igen.
    await user.keyboard('.01');
    expect(valgt.mock.calls).toEqual([['sosu']]);

    // I en åben liste markeres det første match, og intet er valgt før Enter.
    act(() => input.blur());
    await user.click(input);
    await user.keyboard('7');
    expect(input).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: /70\.01/u }).id);
    await user.keyboard('3');
    expect(input).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: /73\.01/u }).id);
    await user.keyboard('5');
    expect(valgt).toHaveBeenCalledTimes(1);
    await user.keyboard('{Enter}');
    expect(input).toHaveValue('Læreroverenskomsten, 50.01 (LC / KL)');
  });

  it('bruger getOptionLabel som fælles labelkilde for menu, lukket visning, typeahead og paste', async () => {
    const user = userEvent.setup();
    const Wrapper = () => {
      const [value, setValue] = React.useState<'a' | 'b'>('a');
      return (
        <StyledDropdown<'a' | 'b'>
          ariaLabel="Valg"
          value={value}
          allowEmpty={false}
          getOptionLabel={(optionValue) => optionValue === 'a' ? 'Kanonisk alfa' : 'Kanonisk beta'}
          onChange={(event) => setValue(event.target.value)}
        >
          <MenuOption value="a">Forældet alfa</MenuOption>
          <MenuOption value="b">Forældet beta</MenuOption>
        </StyledDropdown>
      );
    };
    render(<Wrapper />);

    const input = screen.getByRole('combobox');
    expect(input).toHaveValue('Kanonisk alfa');

    await user.click(input);
    expect(screen.getByRole('option', { name: 'Kanonisk alfa' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Forældet alfa' })).not.toBeInTheDocument();

    act(() => input.focus());
    fireEvent.paste(input, {
      clipboardData: { getData: () => ' kanonisk BETA ' },
    });
    expect(input).toHaveValue('Kanonisk beta');
  });

  it('afviser en mismatch mellem codecets valgmængde og children i DEV', () => {
    expect(() => {
      render(
        <StyledDropdown<'a' | 'b'>
          ariaLabel="Valg"
          value="a"
          allowEmpty={false}
          expectedOptionValues={['a', 'b']}
        >
          <MenuOption value="a">Alfa</MenuOption>
        </StyledDropdown>
      );
    }).toThrow('children-options matcher ikke codecets valgmængde');
  });
});
