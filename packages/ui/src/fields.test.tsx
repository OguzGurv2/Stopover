import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { NumberField, RangeField, StepperField } from './number-field.js';
import { SelectField } from './select-field.js';
import { TextField } from './text-field.js';

describe('TextField', () => {
  it('labels the input and links hint and error through aria-describedby', () => {
    render(<TextField label="Destination" hint="City or area" error="Too long" />);
    const input = screen.getByRole('textbox', { name: 'Destination' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('City or area Too long');
  });

  it('is not marked invalid without an error', () => {
    render(<TextField label="Destination" />);
    expect(screen.getByRole('textbox', { name: 'Destination' })).not.toHaveAttribute(
      'aria-invalid',
    );
  });
});

describe('SelectField', () => {
  it('renders a labelled native select with disabled options', () => {
    render(
      <SelectField
        label="Sort by"
        defaultValue="recommended"
        options={[
          { value: 'recommended', label: 'Recommended' },
          { value: 'price-asc', label: 'Lowest total price', disabled: true },
        ]}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Sort by' });
    expect(select).toHaveValue('recommended');
    expect(screen.getByRole('option', { name: 'Lowest total price' })).toBeDisabled();
  });
});

describe('NumberField', () => {
  it('keeps only digits', async () => {
    const Harness = () => {
      const [value, setValue] = useState('');
      return <NumberField label="Maximum" value={value} onValueChange={setValue} prefix="€" />;
    };
    render(<Harness />);
    const input = screen.getByRole('textbox', { name: 'Maximum' });
    await userEvent.type(input, '1a2.5');
    expect(input).toHaveValue('125');
  });
});

describe('RangeField', () => {
  it('groups both bounds under one legend and commits on Enter', async () => {
    const onCommit = vi.fn();
    const Harness = () => {
      const [range, setRange] = useState({ min: '', max: '' });
      return (
        <RangeField
          legend="Total price"
          min={{ label: 'Minimum', value: range.min }}
          max={{ label: 'Maximum', value: range.max }}
          onChange={setRange}
          onCommit={onCommit}
          prefix="€"
        />
      );
    };
    render(<Harness />);
    const group = screen.getByRole('group', { name: 'Total price' });
    expect(group).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Maximum' }), '400{Enter}');
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox', { name: 'Maximum' })).toHaveValue('400');
  });

  it('disables both inputs together and explains why through the hint', () => {
    render(
      <RangeField
        legend="Total price"
        min={{ label: 'Minimum', value: '' }}
        max={{ label: 'Maximum', value: '' }}
        onChange={() => undefined}
        hint="Add dates to filter by total price."
        disabled
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Minimum' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Maximum' })).toBeDisabled();
    expect(screen.getByRole('group', { name: 'Total price' })).toHaveAccessibleDescription(
      'Add dates to filter by total price.',
    );
  });
});

describe('StepperField', () => {
  function Harness({ initial = 2 }: { initial?: number }) {
    const [value, setValue] = useState(initial);
    return (
      <StepperField
        label="Guests"
        value={value}
        min={1}
        max={6}
        onValueChange={setValue}
        decrementLabel="Remove a guest"
        incrementLabel="Add a guest"
        describeValue={(n) => `${n} guests`}
      />
    );
  }

  it('steps within bounds and disables the button at each end', async () => {
    render(<Harness initial={5} />);
    const input = screen.getByRole('textbox', { name: 'Guests' });
    await userEvent.click(screen.getByRole('button', { name: 'Add a guest' }));
    expect(input).toHaveValue('6');
    expect(screen.getByRole('button', { name: 'Add a guest' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('6 guests');
  });

  it('supports arrow keys and clamps typed values on blur', async () => {
    render(<Harness />);
    const input = screen.getByRole('textbox', { name: 'Guests' });
    await userEvent.type(input, '{ArrowUp}');
    expect(input).toHaveValue('3');
    await userEvent.clear(input);
    await userEvent.type(input, '40');
    await userEvent.tab();
    expect(input).toHaveValue('6');
  });
});
