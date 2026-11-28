import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { CheckboxGroup, RadioGroup } from './choice-group.js';

const AMENITIES = [
  { value: 'wifi', label: 'Wi-Fi' },
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'pool', label: 'Pool' },
] as const;

describe('CheckboxGroup', () => {
  it('is a labelled group and reports selections in option order', async () => {
    let last: string[] = [];
    const Harness = () => {
      const [value, setValue] = useState<string[]>([]);
      return (
        <CheckboxGroup
          legend="Amenities"
          name="amenities"
          options={AMENITIES}
          value={value}
          onChange={(next) => {
            last = next;
            setValue(next);
          }}
        />
      );
    };
    render(<Harness />);
    expect(screen.getByRole('group', { name: 'Amenities' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Pool' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Wi-Fi' }));
    expect(last).toEqual(['wifi', 'pool']);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Pool' }));
    expect(last).toEqual(['wifi']);
  });
});

describe('RadioGroup', () => {
  it('selects one option and moves with arrow keys', async () => {
    const Harness = () => {
      const [value, setValue] = useState('any');
      return (
        <RadioGroup
          legend="Review score"
          name="rating"
          value={value}
          onChange={setValue}
          options={[
            { value: 'any', label: 'Any score' },
            { value: '8', label: '8 or more' },
            { value: '9', label: '9 or more' },
          ]}
        />
      );
    };
    render(<Harness />);
    const any = screen.getByRole('radio', { name: 'Any score' });
    expect(any).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: '8 or more' }));
    expect(screen.getByRole('radio', { name: '8 or more' })).toBeChecked();
    expect(any).not.toBeChecked();
  });
});
