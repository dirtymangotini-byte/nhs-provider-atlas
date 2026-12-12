import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { VersionBadge } from './VersionBadge';
import { APP_BUILD_DATE, APP_COMMIT, APP_VERSION, CHANGELOG } from '../lib/version';

describe('VersionBadge', () => {
  it('shows the version read from package.json', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_COMMIT).not.toBe('');
    expect(APP_BUILD_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(CHANGELOG.at(-1)?.version).toBe(pkg.version.replace(/\.0$/, ''));

    render(<VersionBadge />);
    const button = screen.getByRole('button', {
      name: new RegExp(`Version ${pkg.version.replaceAll('.', '\\.')}`),
    });
    expect(button).toHaveTextContent(`v${pkg.version}`);
  });

  it('opens the version panel with commit, build date and changelog', () => {
    render(<VersionBadge />);
    fireEvent.click(
      screen.getByRole('button', {
        name: new RegExp(`Version ${pkg.version.replaceAll('.', '\\.')}`),
      }),
    );

    const panel = screen.getByRole('dialog');
    expect(panel).toHaveTextContent(`v${pkg.version}`);
    expect(panel).toHaveTextContent(APP_COMMIT);
    expect(panel).toHaveTextContent('The first published atlas.');
    expect(panel).toHaveTextContent('The five-step diagnostic workflow.');
  });
});
