import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { addIsoDays, DateRangeField, type DateRange } from './date-range-field.js';

function Harness({ initial, max }: { initial: DateRange; max?: string }) {
  const [range, setRange] = useState(initial);
  return (
    <DateRangeField
      legend="Dates"
      {...range}
      onChange={setRange}
      min="2027-03-01"
      max={max}
      errors={range.checkOut === '2027-04-30' ? { checkOut: 'Stays are limited to 30 nights' } : {}}
    />
  );
}

describe('addIsoDays', () => {
  it('crosses month, year and DST boundaries without drifting', () => {
    expect(addIsoDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addIsoDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addIsoDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addIsoDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});

describe('DateRangeField', () => {
  it('groups the two native date inputs under a legend', () => {
    render(<Harness initial={{ checkIn: '', checkOut: '' }} />);
    expect(screen.getByRole('group', { name: 'Dates' })).toBeInTheDocument();
    expect(screen.getByLabelText('Check-in')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Check-in')).toHaveAttribute('min', '2027-03-01');
    expect(screen.getByLabelText('Check-out')).toHaveAttribute('min', '2027-03-02');
  });

  it('moves check-out to the next day when check-in is set on or after it', () => {
    render(<Harness initial={{ checkIn: '2027-03-05', checkOut: '2027-03-07' }} />);
    fireEvent.change(screen.getByLabelText('Check-in'), { target: { value: '2027-03-09' } });
    expect(screen.getByLabelText('Check-out')).toHaveValue('2027-03-10');
    expect(screen.getByLabelText('Check-out')).toHaveAttribute('min', '2027-03-10');
  });

  it('keeps a valid later check-out when check-in moves earlier', () => {
    render(<Harness initial={{ checkIn: '2027-03-05', checkOut: '2027-03-07' }} />);
    fireEvent.change(screen.getByLabelText('Check-in'), { target: { value: '2027-03-03' } });
    expect(screen.getByLabelText('Check-out')).toHaveValue('2027-03-07');
  });

  it('does not push check-out past the latest allowed date', () => {
    render(<Harness initial={{ checkIn: '', checkOut: '' }} max="2027-03-10" />);
    fireEvent.change(screen.getByLabelText('Check-in'), { target: { value: '2027-03-10' } });
    expect(screen.getByLabelText('Check-out')).toHaveValue('');
  });

  it('marks the field with an error as invalid and describes it', () => {
    render(<Harness initial={{ checkIn: '2027-03-30', checkOut: '2027-04-30' }} />);
    const checkOut = screen.getByLabelText('Check-out');
    expect(checkOut).toHaveAttribute('aria-invalid', 'true');
    expect(checkOut).toHaveAccessibleDescription('Stays are limited to 30 nights');
    expect(screen.getByLabelText('Check-in')).not.toHaveAttribute('aria-invalid');
  });
});
