import { catalog } from '@stopover/fixtures';
import { render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { describeFacade, facadeSpec } from './facade';
import { StayIllustration } from './stay-illustration';

describe('facade illustrations', () => {
  it('are deterministic: the same stay always draws the same building', () => {
    const stay = catalog.accommodations[5]!;
    expect(renderToStaticMarkup(<StayIllustration stay={stay} />)).toBe(
      renderToStaticMarkup(<StayIllustration stay={stay} />),
    );
  });

  it('gives every one of the 96 stays a distinguishable drawing', () => {
    const signatures = new Set(
      catalog.accommodations.map((stay) => {
        const s = facadeSpec(stay);
        return JSON.stringify([
          s.city.label,
          s.wall.name,
          s.floors,
          s.bays,
          s.door,
          s.accent,
          s.roof,
          s.windows,
          s.doorBay,
        ]);
      }),
    );
    expect(signatures.size).toBe(catalog.accommodations.length);
  });

  it('never contradicts the listing', () => {
    for (const stay of catalog.accommodations) {
      const spec = facadeSpec(stay);
      if (stay.amenities.includes('balcony')) expect(spec.balcony).not.toBe('none');
      expect(spec.stepFree).toBe(stay.amenities.includes('wheelchair-accessible'));
      expect(spec.breakfastAwning).toBe(stay.amenities.includes('breakfast'));
    }
  });

  it('is decorative next to a name and described when it stands alone', () => {
    const stay = catalog.accommodations.find((a) => a.destinationId === 'paris')!;
    const { container, rerender } = render(<StayIllustration stay={stay} />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    rerender(<StayIllustration stay={stay} decorative={false} />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('role', 'img');
    expect(svg.getAttribute('aria-label')).toBe(describeFacade(facadeSpec(stay)));
    expect(svg.getAttribute('aria-label')).toMatch(/^Drawing of a \w+-storey .*Haussmann building/);
  });
});
