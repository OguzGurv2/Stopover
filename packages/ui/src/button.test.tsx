import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { AnchorHTMLAttributes } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button, LinkButton } from './button.js';

describe('Button', () => {
  it('is a real button that defaults to type="button" so it never submits by accident', () => {
    render(<Button>Search</Button>);
    expect(screen.getByRole('button', { name: 'Search' })).toHaveAttribute('type', 'button');
  });

  it('stays focusable but ignores clicks while pending', async () => {
    const onClick = vi.fn();
    render(
      <Button pending onClick={onClick}>
        Reserving
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Reserving' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('LinkButton', () => {
  it('renders a link, optionally through a router link component', () => {
    const RouterLink = ({
      children,
      ...props
    }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
      <a data-router="yes" {...props}>
        {children}
      </a>
    );
    render(
      <>
        <LinkButton href="/trips/">Your trips</LinkButton>
        <LinkButton href="/" as={RouterLink} variant="secondary">
          Search stays
        </LinkButton>
      </>,
    );
    expect(screen.getByRole('link', { name: 'Your trips' })).toHaveAttribute('href', '/trips/');
    expect(screen.getByRole('link', { name: 'Search stays' })).toHaveAttribute(
      'data-router',
      'yes',
    );
  });
});
