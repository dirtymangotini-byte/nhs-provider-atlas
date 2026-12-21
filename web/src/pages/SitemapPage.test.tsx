import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { SitemapPage } from './SitemapPage';

describe('SitemapPage', () => {
  it('lists What happens if? (Simulate) once and points to /simulate', () => {
    render(
      <MemoryRouter>
        <SitemapPage />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole('link');
    const simulateLinks = links.filter((link) => link.getAttribute('href') === '/simulate');
    expect(simulateLinks).toHaveLength(1);
    expect(simulateLinks[0]).toHaveTextContent('What happens if? (Simulate)');
    expect(links.some((link) => link.getAttribute('href') === '/escalation')).toBe(false);
    expect(screen.getAllByRole('link', { name: 'What happens if? (Simulate)' })).toHaveLength(1);
  });
});
