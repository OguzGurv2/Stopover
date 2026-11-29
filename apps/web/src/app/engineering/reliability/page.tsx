import type { Metadata } from 'next';
import { ReliabilityDashboard } from '@/features/reliability/dashboard/reliability-dashboard';

export const metadata: Metadata = {
  title: 'Reliability',
  description:
    'SLIs against objectives, error budgets and burn-rate alerts for the Stopover demo, with failure scenarios, a browser workload and a simulated 28-day history.',
};

/** Its own route, so the dashboard, its maths and its charts load only here. */
export default function ReliabilityPage() {
  return <ReliabilityDashboard />;
}
