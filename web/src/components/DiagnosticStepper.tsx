import './DiagnosticStepper.css';

const STEPS = [
  {
    number: 1,
    title: 'Find the exception',
    text: 'Use the existing stage 2 signals to rank current trust-measure rows.',
  },
  {
    number: 2,
    title: 'Pick the tier',
    text: 'National and region, ICB, or one trust board.',
  },
  {
    number: 3,
    title: 'Check the gate',
    text: 'Denominator, reporting completeness, coding risk and estimator sensitivity.',
  },
  {
    number: 4,
    title: 'Cross-sector coupling',
    text: 'Not built yet. This part stops at the trust-level exception.',
  },
  {
    number: 5,
    title: 'Escalation what-if',
    text: 'Not built yet. This part stops at the trust-level exception.',
  },
] as const;

export function DiagnosticStepper({ current = 1 }: { current?: 1 | 2 | 3 }) {
  return (
    <section className="route-stepper" aria-label="Five-step diagnostic route">
      <div className="route-stepper-head">
        <h2 className="label">The diagnostic route</h2>
        <span className="fine">Steps 1–3 are built · steps 4–5 are not built yet</span>
      </div>
      <ol className="route-steps">
        {STEPS.map((step) => {
          const built = step.number <= 3;
          const state = !built
            ? 'is-unbuilt'
            : step.number < current
              ? 'is-done'
              : step.number === current
                ? 'is-current'
                : 'is-next';
          return (
            <li className={`route-step ${state}`} key={step.number}>
              <span className="route-step-number">{built ? step.number : '—'}</span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
                <span className="route-step-tag">
                  {built ? (step.number === current ? 'You are here' : 'Built') : 'Not built'}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
