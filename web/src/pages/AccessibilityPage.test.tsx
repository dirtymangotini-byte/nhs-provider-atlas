import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AccessibilityPage } from './AccessibilityPage';
import { AUTOMATED_ROUTES } from '../lib/accessibility';

describe('AccessibilityPage', () => {
  it('states the automated route count and does not claim a manual audit', () => {
    render(
      <MemoryRouter>
        <AccessibilityPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(String(AUTOMATED_ROUTES.length))).toBeInTheDocument();
    expect(screen.getAllByText('Automated only').length).toBeGreaterThan(0);
    expect(screen.getByText(/Screen-reader labels and walkthrough/)).toBeInTheDocument();
    expect(screen.getByText(/has not done a walkthrough/)).toBeInTheDocument();
    expect(screen.queryByText(/WCAG certified/i)).not.toBeInTheDocument();
  });
});
