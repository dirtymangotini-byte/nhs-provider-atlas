import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflinePage } from './OfflinePage';

vi.mock('../lib/offline', async () => {
  const actual = await vi.importActual<typeof import('../lib/offline')>('../lib/offline');
  return {
    ...actual,
    canUseOffline: () => true,
    whenServiceWorkerReady: async () => true,
    getCacheEstimate: async () => ({ usage: 2048, quota: 4096 }),
    clearOfflineCache: vi.fn(async () => true),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderPage() {
  return render(
    <MemoryRouter>
      <OfflinePage />
    </MemoryRouter>,
  );
}

describe('OfflinePage', () => {
  it('shows the status, cache estimate and limits', async () => {
    renderPage();

    expect(
      screen.getByRole('heading', { name: 'Keep the atlas with you when the signal drops.' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Cached pages are ready')).toBeInTheDocument();
    expect(await screen.findByText('2.0 kB used')).toBeInTheDocument();
    expect(screen.getByText(/Map tiles are not cached/i)).toBeInTheDocument();
    expect(screen.getByText(/This page does not make a full offline copy/i)).toBeInTheDocument();
  });

  it('does not clear the cache when the reader cancels', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage();
    await screen.findByText('Cached pages are ready');

    fireEvent.click(screen.getByRole('button', { name: 'Clear offline cache' }));
    expect(confirm).toHaveBeenCalled();
    expect(screen.queryByText(/The offline cache is clear/i)).not.toBeInTheDocument();
  });

  it('confirms a clear and reports success', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();
    await screen.findByText('Cached pages are ready');

    fireEvent.click(screen.getByRole('button', { name: 'Clear offline cache' }));

    await waitFor(() => {
      expect(screen.getByText(/The offline cache is clear/i)).toBeInTheDocument();
    });
  });
});
