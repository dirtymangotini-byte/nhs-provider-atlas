import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { VersionBadge } from './VersionBadge';
import { APP_BUILD_DATE, APP_COMMIT, APP_VERSION, CHANGELOG } from '../lib/version';

describe('VersionBadge', () => {
  it('shows the version and build as plain text, not a control', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_COMMIT).not.toBe('');
    expect(APP_BUILD_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(CHANGELOG.at(-1)?.version).toBe(pkg.version.replace(/\.0$/, ''));

    render(<VersionBadge />);
    const chip = screen.getByText(`v${pkg.version}`).closest('.version-badge') as HTMLElement;
    expect(chip).not.toBeNull();
    expect(chip.tagName).toBe('SPAN');
    expect(chip).toHaveTextContent(`v${pkg.version}`);
    expect(chip).toHaveTextContent(APP_COMMIT);
    expect(chip).not.toHaveAttribute('role');
    expect(chip).not.toHaveAttribute('tabindex');
    expect(chip).not.toHaveAttribute('aria-haspopup');
    expect(chip).not.toHaveAttribute('aria-expanded');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    fireEvent.click(chip);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    chip.focus();
    expect(document.activeElement).not.toBe(chip);
  });
});
