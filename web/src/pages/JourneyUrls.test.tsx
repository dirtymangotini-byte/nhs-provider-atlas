import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchCouplingSummary,
  fetchEscalation,
  fetchExceptionTrust,
  fetchSiteIndex,
  fetchTrust,
} from '../api/client';
import type {
  CouplingSummary,
  EscalationPayload,
  ExceptionTrustDetail,
  SiteIndex,
  TrustDetail,
} from '../api/types';
import { DiagnosePage } from './DiagnosePage';
import { EscalationPage } from './EscalationPage';
import { TriagePage } from './TriagePage';
import { ValidatePage } from './ValidatePage';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    fetchSiteIndex: vi.fn(),
    fetchTrust: vi.fn(),
    fetchExceptionTrust: vi.fn(),
    fetchEscalation: vi.fn(),
    fetchCouplingSummary: vi.fn(),
  };
});

const DATA = resolve(__dirname, '../../../samples/public/data');

function read<T>(path: string): T {
  return JSON.parse(readFileSync(resolve(DATA, path), 'utf8')) as T;
}

const index = read<SiteIndex>('index.json');

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname + location.search}</span>;
}

function renderAt(entry: string, pattern: string, element: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path={pattern}
            element={
              <>
                {element}
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  vi.mocked(fetchTrust).mockImplementation(async (code: string) =>
    read<TrustDetail>(`trusts/${code.toUpperCase()}.json`),
  );
  vi.mocked(fetchExceptionTrust).mockImplementation(async (code: string) =>
    read<ExceptionTrustDetail>(`exceptions/trusts/${code.toUpperCase()}.json`),
  );
  vi.mocked(fetchEscalation).mockResolvedValue(read<EscalationPayload>('escalation.json'));
  vi.mocked(fetchCouplingSummary).mockResolvedValue(read<CouplingSummary>('coupling-summary.json'));
});

describe('the trust code stays in the address across the working path', () => {
  it('Triage links a trust to Diagnose with its ODS code in the address', async () => {
    renderAt('/triage', '/triage', <TriagePage />);
    const links = await screen.findAllByRole('link', { name: 'Diagnose →' });
    expect(links[0]).toHaveAttribute('href', '/diagnose?trust=RNS');
  });

  it('Diagnose puts the resolved trust code in the address and carries it to Validate', async () => {
    renderAt('/diagnose', '/diagnose', <DiagnosePage />);
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/diagnose?trust=RNS'),
    );
    expect(screen.getByLabelText('Trust carried from Triage')).toHaveValue('RNS');
    expect(screen.getByRole('link', { name: 'Continue to Validate →' })).toHaveAttribute(
      'href',
      '/validate?trust=RNS',
    );
  });

  it('Validate puts the trust code in the address and carries it to Simulate', async () => {
    renderAt('/validate', '/validate', <ValidatePage />);
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/validate?trust=RNS'),
    );
    expect(screen.getByLabelText('Trust carried from Diagnose')).toHaveValue('RNS');
    expect(screen.getByRole('link', { name: 'Continue to Simulate →' })).toHaveAttribute(
      'href',
      '/simulate?trust=RNS',
    );
  });

  it('Simulate puts the default trust code in the address', async () => {
    renderAt('/simulate', '/simulate', <EscalationPage />);
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/simulate?trust=RYJ'),
    );
    expect(screen.getByLabelText('Trust')).toHaveValue('RYJ');
  });

  it('reopening a shared Diagnose link keeps the trust from the address', async () => {
    renderAt('/diagnose?trust=R1H', '/diagnose', <DiagnosePage />);
    await waitFor(() =>
      expect(screen.getByLabelText('Trust carried from Triage')).toHaveValue('R1H'),
    );
    expect(screen.getByTestId('location')).toHaveTextContent('/diagnose?trust=R1H');
  });
});
