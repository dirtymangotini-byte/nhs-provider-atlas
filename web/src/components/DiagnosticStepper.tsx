import { Link, useSearchParams } from 'react-router-dom';
import './DiagnosticStepper.css';

const STEPS = [
  {
    number: 1,
    title: 'Triage',
    question: 'Where is pressure?',
    detail: 'Triage: rank the monthly atlas pressure index.',
    path: '/triage',
  },
  {
    number: 2,
    title: 'Diagnose',
    question: 'Why is it there?',
    detail: 'Diagnose: the flow chain, local capacity and are two measures linked?',
    path: '/diagnose',
  },
  {
    number: 3,
    title: 'Validate',
    question: 'Is it real?',
    detail: 'Validate: check if a change is real (statistical process control and correction).',
    path: '/validate',
  },
  {
    number: 4,
    title: 'Simulate',
    question: 'What happens if?',
    detail: 'Simulate: escalation and corridor care arithmetic.',
    path: '/simulate',
  },
] as const;

/** The four-step working path. The current selection travels in the URL. */
export function DiagnosticStepper({ current = 1 }: { current?: 1 | 2 | 3 | 4 }) {
  const [params] = useSearchParams();
  const carry = new URLSearchParams();
  for (const key of ['trust', 'region', 'icb', 'measure', 'outcome', 'month']) {
    const value = params.get(key);
    if (value) carry.set(key, value);
  }
  const query = carry.toString();

  return (
    <section className="route-stepper" aria-label="Four-step working path">
      <div className="route-stepper-head">
        <h2 className="label">The working path</h2>
        <span className="fine">Your selection stays in the address</span>
      </div>
      <ol className="route-steps">
        {STEPS.map((step) => {
          const state = step.number === current ? 'is-current' : step.number < current ? 'is-done' : '';
          const href = `${step.path}${query ? `?${query}` : ''}`;
          return (
            <li className={`route-step ${state}`.trim()} key={step.number}>
              <span className="route-step-number" aria-hidden="true">
                {step.number}
              </span>
              <div>
                <h3>
                  <Link className="route-step-link" to={href}>
                    {step.title}
                  </Link>
                </h3>
                <p>{step.question}</p>
                <span className="route-step-tag">
                  {step.number === current ? 'You are here' : step.detail}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
