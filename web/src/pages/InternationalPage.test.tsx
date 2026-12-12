import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { InternationalPage } from './InternationalPage';

function renderPage() {
  return render(
    <MemoryRouter>
      <InternationalPage />
    </MemoryRouter>,
  );
}

describe('InternationalPage', () => {
  it('shows five measures with the UK and the OECD average', () => {
    renderPage();
    expect(screen.getByText('How England compares.')).toBeTruthy();
    const articles = screen.getAllByRole('article');
    expect(articles).toHaveLength(5);
    expect(screen.getByText('Hospital beds per 1,000 population')).toBeTruthy();
    const beds = screen.getByRole('article', { name: 'Hospital beds per 1,000 population' });
    expect(within(beds).getByText('United Kingdom')).toBeTruthy();
    expect(within(beds).getByText('OECD average')).toBeTruthy();
    expect(within(beds).getAllByText('2.4').length).toBeGreaterThan(0);
  });

  it('puts the source and year beside each measure', () => {
    renderPage();
    expect(screen.getAllByText(/Source: OECD Health Statistics 2025\. Data year 2023\./)).toHaveLength(5);
  });

  it('states the standardisation for admissions and mortality', () => {
    renderPage();
    expect(screen.getByText(/age-sex standardised to the 2015 OECD population/i)).toBeTruthy();
    expect(screen.getAllByText(/People aged 45 and over/i)).toHaveLength(2);
  });

  it('says what the page cannot tell you and does not invent a day surgery figure', () => {
    renderPage();
    expect(screen.getByText(/no day surgery comparison/i)).toBeTruthy();
    expect(screen.getByText(/no international bed occupancy comparison/i)).toBeTruthy();
    expect(screen.queryByRole('article', { name: /day surgery/i })).toBeNull();
  });

  it('says the note reports the United Kingdom, not England alone', () => {
    renderPage();
    expect(screen.getByText(/reports the United Kingdom/i)).toBeTruthy();
  });
});
