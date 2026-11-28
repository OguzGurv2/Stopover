import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Button } from './button.js';
import { Dialog } from './dialog.js';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Cancel reservation</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Cancel this reservation?"
        description="You get a full refund of €412."
        footer={<Button onClick={() => setOpen(false)}>Keep reservation</Button>}
      />
    </>
  );
}

describe('Dialog', () => {
  it('opens as a modal with an accessible name and description', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel reservation' }));
    const dialog = screen.getByRole('dialog', { name: 'Cancel this reservation?' });
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAccessibleDescription('You get a full refund of €412.');
  });

  it('closes on Escape and returns focus to the button that opened it', async () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Cancel reservation' });
    await userEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await screen.findByRole('button', { name: 'Cancel reservation' });
    expect(dialog).not.toHaveAttribute('open');
    expect(trigger).toHaveFocus();
  });

  it('closes from the close button', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel reservation' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('dialog', { hidden: true })).not.toHaveAttribute('open');
  });
});
