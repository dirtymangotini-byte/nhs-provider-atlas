import { useSearchParams } from 'react-router-dom';
import { ChangeDigest } from '../components/ChangeDigest';
import { SaveViewForm, SavedViews } from '../components/SavedViews';
import './MyViewsPage.css';

export function MyViewsPage() {
  const [params] = useSearchParams();
  const from = params.get('from');
  const target = from && from.startsWith('/') ? from : undefined;

  return (
    <div className="container page my-views-page">
      <header className="page-head">
        <p className="eyebrow">My views</p>
        <h1 className="display">Keep a link to the question you were asking.</h1>
        <p className="lede">
          A saved view keeps the full address, a name and an optional note. It stays in this
          browser. There is no account and no server copy.
        </p>
      </header>

      <SaveViewForm url={target} />
      <SavedViews />
      <ChangeDigest />

      <section className="method-block" aria-label="What saved views can do">
        <h2 className="label">What a saved view can and cannot do</h2>
        <p>
          It can return you to the same page, filter, scope and selection. It can hold a note about
          why you saved it. It can be renamed, deleted and exported as JSON.
        </p>
        <p className="fine">
          It cannot watch for a change, send an email, notify a phone or update itself. The atlas is
          a static site. A saved view is not an alert. To see a new month, open the view and read
          the period named on the page.
        </p>
      </section>

      <p className="fine">
        Saved views are stored under <span className="mono">atlas.savedViews.v1</span> in this
        browser. Clearing site data deletes them.
      </p>
    </div>
  );
}
