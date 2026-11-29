import type { Metadata } from 'next';
import { ExperimentsDashboard } from '@/features/experiments/dashboard/experiments-dashboard';

export const metadata: Metadata = {
  title: 'Experiments',
  description:
    'The search-card A/B test: assignment, exposure, funnels, statistics and decision readiness, on simulated participants and your own demo events.',
};

/** Its own route, so the analysis code and charts load only here (route-level code splitting). */
export default function ExperimentsPage() {
  return <ExperimentsDashboard />;
}
