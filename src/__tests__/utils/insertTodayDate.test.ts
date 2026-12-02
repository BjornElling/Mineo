import { insertTodayDate, resolveInsertTodayDisabledReason } from '../../utils/insertTodayDate';
import { toISODateString } from '../../types/branded';

// ─── resolveInsertTodayDisabledReason ─────────────────────────────────────────

describe('resolveInsertTodayDisabledReason', () => {
  const today = toISODateString('2026-11-18');
  const max = toISODateString('2026-12-31');

  it('er aktiv, når dags dato ligger inden for feltets interval', () => {
    expect(resolveInsertTodayDisabledReason({
      today, max, lowerBounds: [{ date: toISODateString('2026-11-18'), labelBestemt: 'virkningsdatoen' }],
    })).toBeUndefined();
  });

  it('navngiver satsdækningens slutdato, når dags dato er efter den', () => {
    expect(resolveInsertTodayDisabledReason({ today, max: toISODateString('2025-12-31') }))
      .toBe('Der kan kun foretages beregninger frem til 31. december 2025');
  });

  it('navngiver den første nedre grænse, dags dato er før', () => {
    expect(resolveInsertTodayDisabledReason({
      today,
      max,
      lowerBounds: [
        undefined,
        { date: toISODateString('2026-12-01'), labelBestemt: 'virkningsdatoen' },
        { date: toISODateString('2026-12-15'), labelBestemt: 'skadedatoen' },
      ],
    })).toBe('Dags dato er før virkningsdatoen (01-12-2026)');
  });
});

// ─── insertTodayDate ──────────────────────────────────────────────────────────

describe('insertTodayDate', () => {
  it('afleverer den lokale kalenderdag til feltets commit én gang', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 5, 5, 12));
    const onCommit = vi.fn();

    insertTodayDate({ onCommit });

    expect(onCommit).toHaveBeenCalledExactlyOnceWith('2026-06-05');
  });
});
