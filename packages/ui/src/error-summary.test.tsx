import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ErrorSummary } from './error-summary.js';
import { TextField } from './text-field.js';

describe('ErrorSummary', () => {
  it('takes focus when it appears and links each error to its field', async () => {
    render(
      <>
        <ErrorSummary
          title="There is a problem"
          errors={[
            { fieldId: 'check-out', message: 'Check-out must be after check-in' },
            { message: 'This room is no longer available' },
          ]}
        />
        <TextField id="check-out" label="Check-out" />
      </>,
    );
    const summary = screen.getByRole('alert');
    expect(summary).toHaveFocus();
    expect(screen.getByText('This room is no longer available')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Check-out must be after check-in' }));
    expect(screen.getByRole('textbox', { name: 'Check-out' })).toHaveFocus();
  });

  it('renders nothing without errors', () => {
    const { container } = render(<ErrorSummary title="There is a problem" errors={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
