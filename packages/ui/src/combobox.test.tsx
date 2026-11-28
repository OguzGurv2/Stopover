import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Combobox, type ComboboxOption } from './combobox.js';

const CITIES: ComboboxOption[] = [
  { value: 'amsterdam', label: 'Amsterdam', description: 'Netherlands' },
  { value: 'athens', label: 'Athens', description: 'Greece' },
  { value: 'barcelona', label: 'Barcelona', description: 'Spain' },
];

function Harness({ onSelect = vi.fn() }: { onSelect?: (o: ComboboxOption) => void }) {
  const [text, setText] = useState('');
  const options = CITIES.filter((c) => c.label.toLowerCase().includes(text.toLowerCase()));
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <Combobox
        label="Destination"
        inputValue={text}
        onInputChange={setText}
        options={options}
        onSelect={(option) => {
          setText(option.label);
          onSelect(option);
        }}
      />
    </form>
  );
}

describe('Combobox', () => {
  it('exposes the combobox pattern and opens on typing', async () => {
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'Destination' });
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveAttribute('aria-autocomplete', 'list');
    await userEvent.type(input, 'a');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('option')).toHaveLength(3);
    await userEvent.type(input, 'th');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('1 suggestion');
  });

  it('moves the highlight with arrow keys and selects with Enter, keeping focus in the input', async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    const input = screen.getByRole('combobox', { name: 'Destination' });
    await userEvent.click(input);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const highlighted = screen.getByRole('option', { name: /Athens/ });
    expect(highlighted).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', highlighted.id);
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith(CITIES[1]);
    expect(input).toHaveValue('Athens');
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on Escape without changing the text', async () => {
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'Destination' });
    await userEvent.type(input, 'bar');
    await userEvent.keyboard('{Escape}');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveValue('bar');
  });

  it('selects with a pointer', async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('combobox', { name: 'Destination' }));
    await userEvent.click(screen.getByRole('option', { name: /Barcelona/ }));
    expect(onSelect).toHaveBeenCalledWith(CITIES[2]);
  });
});
