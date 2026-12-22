// @vitest-environment jsdom
import { MenuItem } from '@mui/material';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChoiceField from '../../../../inputCore/react/fields/ChoiceField';
import { skadestypeEnum } from '../../../../schemas/formSchemas/enumSchemas';
import { renderWithTestInputRuntime } from '../../testInputRuntime';
import { skadestypeField, testLocation } from '../../testCatalog';

// `shownValue` er et udgangspunkt fra et andet valg. Det vises, men gemmes først, når brugeren vælger det.
describe('ChoiceField – vist udgangspunkt', () => {
  const [udgangspunkt, andet] = skadestypeEnum.options;
  const vis = () => renderWithTestInputRuntime(
    <ChoiceField field={skadestypeField.bind()} location={testLocation('choice-shown')} shownValue={udgangspunkt}>
      {skadestypeEnum.options.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
    </ChoiceField>
  );
  const gemt = ({ runtime }: ReturnType<typeof vis>) => runtime.store.getState().input.sections.stamdata?.skadestype;

  it('vises uden at blive gemt, og listen har ingen tom mulighed', async () => {
    const user = userEvent.setup();
    const mounted = vis();
    const combobox = screen.getByRole('combobox');
    expect(combobox).toHaveValue(udgangspunkt);
    expect(gemt(mounted)).toBeUndefined();
    await user.click(combobox);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([...skadestypeEnum.options]);
  });

  it('brugerens valg gemmes og vises i stedet', async () => {
    const user = userEvent.setup();
    const mounted = vis();
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: andet }));
    expect(gemt(mounted)).toBe(andet);
    expect(screen.getByRole('combobox')).toHaveValue(andet);
  });

  it('det viste udgangspunkt kan vælges udtrykkeligt', async () => {
    const user = userEvent.setup();
    const mounted = vis();
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: udgangspunkt }));
    expect(gemt(mounted)).toBe(udgangspunkt);
  });
});
