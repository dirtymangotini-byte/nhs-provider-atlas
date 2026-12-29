import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AboutPage } from './AboutPage';
import { DocsPage } from './DocsPage';

describe('About this project', () => {
  it('explains the purpose, audience, data, build and links to live pages', () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'A public atlas of NHS provider data, built from published sources.',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'One place to read the published picture' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Paths for NHS staff and the public, and a public record of the work',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/clients and recruiters/)).toBeInTheDocument();
    expect(screen.getAllByText(/Python data pipeline/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/React and TypeScript front end/).length).toBeGreaterThan(0);
    expect(screen.getByText(/201 trusts in the Q2 2026\/27 league table, published on 15 December 2026/)).toBeInTheDocument();
    expect(screen.getByText(/3 of the 154 published codes/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Find the path for your role/ })).toHaveAttribute('href', '/hub');
    expect(screen.getByRole('link', { name: /NOF overview and map/ })).toHaveAttribute('href', '/nof');
    expect(screen.getByRole('link', { name: /Open the manifest/ })).toHaveAttribute('href', '/manifest');
    expect(screen.getByRole('link', { name: /Technical docs/ })).toHaveAttribute('href', '/docs');
    expect(screen.getByRole('link', { name: /Accessibility record/ })).toHaveAttribute('href', '/accessibility');
  });

  it('is linked from the Docs page without changing the existing docs sections', () => {
    render(
      <MemoryRouter>
        <DocsPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /About this project: what the atlas is/ })).toHaveAttribute('href', '/about');
    expect(screen.getByRole('heading', { name: 'From a published file to a page' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Correction and suppression' })).toBeInTheDocument();
  });
});
