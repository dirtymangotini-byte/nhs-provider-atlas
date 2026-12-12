import { Link } from 'react-router-dom';
import './DiagnosticStepper.css';

const STEPS = [
  {
    number: 1,
    title: 'Find the exception',
    text: 'Use the existing stage 2 signals to rank current trust-measure rows.',
    path: '/exceptions',
  },
  {
    number: 2,
    title: 'Pick the tier',
    text: 'National and region, ICB, or one trust board.',
    path: '/exceptions',
  },
  {
    number: 3,
    title: 'Check the gate',
    text: 'Denominator, reporting completeness, coding risk and estimator sensitivity.',
    path: '/exceptions',
  },
  {
    number: 4,
    title: 'Cross-sector coupling',
    text: 'Pair the monthly signals, with a lag and association caveat.',
    path: '/coupling',
  },
  {
    number: 5,
    title: 'Escalation what-if',
    text: 'Arithmetic scenarios, clinical checks and stated causal limits.',
    path: '/escalation',
  },
] as const;

export function DiagnosticStepper({ current = 1 }: { current?: 1 | 2 | 3 | 4 | 5 }) {
  return (
    <section className="route-stepper" aria-label="Five-step diagnostic route">
      <div className="route-stepper-head">
        <h2 className="label">The diagnostic route</h2>
        <span className="fine">All five steps are built</span>
      </div>
      <ol className="route-steps">
        {STEPS.map((step) => {
          const state =
            step.number < current ? 'is-done' : step.number === current ? 'is-current' : 'is-next';
          return (
            <li className={`route-step ${state}`} key={step.number} aria-current={step.number === current ? 'step' : undefined}>
              <span className="route-step-number">{step.number}</span>
              <div>
                <h3>
                  <Link className="route-step-link" to={step.path}>
                    {step.title}
                  </Link>
                </h3>
                <p>{step.text}</p>
                <span className="route-step-tag">
                  {step.number === current ? 'Built · you are here' : 'Built'}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
