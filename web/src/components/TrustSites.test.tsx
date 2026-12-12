import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { TrustSite } from '../api/types';
import { TrustSites } from './TrustSites';

const source = {
  label: 'NHS England Organisation Data Service, NHS Trust Sites (ets)',
  url: 'https://example.test/ets',
  refreshed: '2026-12-11',
  note: 'ODS does not publish a site-type field.',
};

function site(overrides: Partial<TrustSite> & Pick<TrustSite, 'id' | 'name'>): TrustSite {
  return {
    code: `S${overrides.id}`,
    type: 'other',
    type_label: 'Other',
    address: [],
    town: null,
    postcode: null,
    cqc_matched: false,
    rating: null,
    rating_date: null,
    cqc_url: null,
    shared: false,
    other_trusts: [],
    ...overrides,
  };
}

const sites: TrustSite[] = [
  site({
    id: 1,
    name: 'ALPHA HOSPITAL',
    code: 'A001',
    type: 'hospital',
    type_label: 'Hospital',
    address: ['1 Test Road'],
    town: 'Leeds',
    postcode: 'LS1 1AA',
    cqc_matched: true,
    rating: 'Good',
    cqc_url: 'https://www.cqc.org.uk/location/A001',
  }),
  site({ id: 2, name: 'BETA CLINIC', code: 'B002', type: 'clinic', type_label: 'Clinic' }),
  ...Array.from({ length: 23 }, (_, index) =>
    site({ id: index + 3, name: `SITE ${String(index + 3).padStart(2, '0')}` }),
  ),
];

function renderSites(rows: TrustSite[], withSource = true) {
  return render(
    <MemoryRouter>
      <TrustSites sites={rows} source={withSource ? source : undefined} />
    </MemoryRouter>,
  );
}

describe('TrustSites', () => {
  it('shows the count, the CQC match and the source date', () => {
    renderSites(sites);

    expect(screen.getByRole('heading', { name: 'Sites: 25' })).toBeVisible();
    expect(screen.getByText('1 with a CQC location match')).toBeVisible();
    expect(screen.getByText(/refreshed 11 December 2026/)).toBeVisible();
    expect(screen.getByText(/ODS does not publish a site-type field/)).toBeVisible();
  });

  it('filters a large list by name, code and postcode', () => {
    renderSites(sites);
    const filter = screen.getByLabelText('Filter sites');

    expect(screen.getAllByRole('row')).toHaveLength(26);

    fireEvent.change(filter, { target: { value: 'beta' } });

    expect(screen.getByText('BETA CLINIC')).toBeVisible();
    expect(screen.queryByText('ALPHA HOSPITAL')).not.toBeInTheDocument();
  });

  it('shows not held instead of a blank CQC, address or postcode', () => {
    renderSites([sites[1]]);

    expect(screen.getAllByText('Not held').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('link', { name: /CQC record/ })).not.toBeInTheDocument();
  });

  it('links a matched CQC rating and a directory entry', () => {
    renderSites([sites[0]]);

    expect(screen.getByRole('link', { name: /CQC record for ALPHA HOSPITAL/ })).toHaveAttribute(
      'href',
      'https://www.cqc.org.uk/location/A001',
    );
    expect(screen.getByRole('link', { name: 'Open →' })).toHaveAttribute(
      'href',
      '/providers?provider=1',
    );
    expect(within(screen.getByRole('table')).getByText('Good')).toBeVisible();
  });

  it('says plainly when ODS holds no sites for a trust', () => {
    renderSites([]);

    expect(screen.getByRole('heading', { name: 'Sites: 0' })).toBeVisible();
    expect(screen.getByText(/ODS holds no site records for this trust/)).toBeVisible();
    expect(screen.getByText(/ODS does not hold a site list for every trust/)).toBeVisible();
  });
});
