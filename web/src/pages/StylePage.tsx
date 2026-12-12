import './StylePage.css';

const COLOURS = [
  ['Paper', '--paper', '#FAF8F4', 'Page background'],
  ['Ink', '--ink', '#14130F', 'Body and headings'],
  ['Ink 2', '--ink-2', '#4B463C', 'Secondary text'],
  ['Ink 3', '--ink-3', '#6B655A', 'Small print and labels'],
  ['Accent', '--accent', '#14503C', 'Links and the active scope'],
  ['Accent deep', '--accent-deep', '#0D382A', 'Hover'],
  ['Signal', '--signal', '#9C3512', 'Warnings and above-threshold values'],
  ['Rule', '--rule', '#D9D2C5', 'Hairline rules'],
];

const CHART_COLOURS = [
  ['Accent', '--chart-accent', '#14503C'],
  ['Strong', '--chart-strong', '#2F6A53'],
  ['Mid', '--chart-mid', '#5C8A75'],
  ['Soft', '--chart-soft', '#93B2A1'],
  ['Pale', '--chart-pale', '#C2D3C8'],
  ['Mist', '--chart-mist', '#DDE8E1'],
  ['Signal', '--chart-signal', '#9C3512'],
  ['Muted', '--chart-muted', '#C9C2B4'],
];

const TYPE_SCALE = [
  ['Page title', '42px / 1.02', 'display'],
  ['Section heading', '24px / 1.12', 'section'],
  ['Body', '16.5px / 1.62', 'body'],
  ['Small print', '13px / 1.5', 'small'],
  ['Label', '10.5px / 1.35, tracked', 'label'],
];

export function StylePage() {
  return (
    <div className="container page style-page">
      <header className="page-head">
        <p className="eyebrow">Reference</p>
        <h1 className="display">The style system</h1>
        <p className="lede">
          One editorial language for the atlas: warm paper, near-black ink, one deep green
          accent and one warm signal. Every value lives in{' '}
          <span className="mono">styles/tokens.css</span>; every chart reads the same palette in{' '}
          <span className="mono">lib/chartColors.ts</span>.
        </p>
      </header>

      <section className="style-section" aria-labelledby="style-colour">
        <div className="chart-title">
          <h2 className="label" id="style-colour">Colour</h2>
          <span className="fine">Body text passes WCAG AA</span>
        </div>
        <ul className="swatches">
          {COLOURS.map(([name, token, hex, use]) => (
            <li key={token}>
              <span className="swatch" style={{ background: `var(${token})` }} aria-hidden="true" />
              <span className="swatch-body">
                <strong>{name}</strong>
                <span className="mono">{hex}</span>
                <span className="fine">{use}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="style-section" aria-labelledby="style-type">
        <div className="chart-title">
          <h2 className="label" id="style-type">Type scale</h2>
          <span className="fine">Newsreader for titles, Inter for the interface</span>
        </div>
        <div className="type-specimens">
          <p className="type-display">Every provider, every area.</p>
          <h2 className="type-section">A section heading in Newsreader</h2>
          <p className="type-body">
            Body text is set in Inter at 16.5 pixels with open leading, so long explanatory
            passages stay calm. Figures use tabular numerals in every table and every summary
            line.
          </p>
          <p className="fine">Small print is 13 pixels and uses the quiet ink.</p>
          <p className="label">Label · 10.5 pixels, tracked</p>
        </div>
        <table className="results-table style-table">
          <thead>
            <tr>
              <th scope="col">Role</th>
              <th scope="col">Size / leading</th>
              <th scope="col">Typeface</th>
            </tr>
          </thead>
          <tbody>
            {TYPE_SCALE.map(([role, size, kind]) => (
              <tr key={role}>
                <th scope="row">{role}</th>
                <td className="mono">{size}</td>
                <td>{kind === 'display' || kind === 'section' ? 'Newsreader' : 'Inter'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="style-section" aria-labelledby="style-chart">
        <div className="chart-title">
          <h2 className="label" id="style-chart">Chart palette</h2>
          <span className="fine">A sequential ramp from the accent, plus one signal</span>
        </div>
        <ol className="chart-ramp">
          {CHART_COLOURS.map(([name, token, hex]) => (
            <li key={token}>
              <span className="ramp-block" style={{ background: `var(${token})` }} aria-hidden="true" />
              <strong>{name}</strong>
              <span className="mono">{hex}</span>
            </li>
          ))}
        </ol>
        <p className="fine style-note">
          Series that matter use the accent. Comparison series use the grey. Gridlines are faint
          and sparse; axes are thin and labelled directly where the chart allows it.
        </p>
      </section>

      <section className="style-section" aria-labelledby="style-space">
        <div className="chart-title">
          <h2 className="label" id="style-space">Space and rules</h2>
        </div>
        <p className="style-body-copy">
          Spacing runs on a 4-pixel scale from 4 to 96 pixels. The content column is 1240 pixels
          wide and the reading measure is 68 characters. Surfaces are separated by hairline rules,
          never shadows or rounded cards. Hover and focus use one 120-millisecond colour
          transition; nothing moves on load.
        </p>
        <div className="space-demo" aria-hidden="true">
          <span style={{ width: 'var(--space-2)' }} />
          <span style={{ width: 'var(--space-4)' }} />
          <span style={{ width: 'var(--space-5)' }} />
          <span style={{ width: 'var(--space-6)' }} />
          <span style={{ width: 'var(--space-8)' }} />
        </div>
      </section>
    </div>
  );
}
