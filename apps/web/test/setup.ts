import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { createElement, type AnchorHTMLAttributes } from 'react';
import { afterEach, vi } from 'vitest';

// Next's Link needs the app router at runtime; in component tests a plain anchor is enough.
vi.mock('next/link', () => ({
  default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) =>
    createElement('a', { href, ...props }),
}));

afterEach(() => {
  cleanup();
});
