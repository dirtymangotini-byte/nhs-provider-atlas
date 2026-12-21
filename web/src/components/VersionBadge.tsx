import { APP_COMMIT, APP_VERSION } from '../lib/version';
import './VersionBadge.css';

export function VersionBadge() {
  return (
    <span className="version-badge">
      <span>v{APP_VERSION}</span>{' '}
      <span className="version-hash">{APP_COMMIT}</span>
    </span>
  );
}
