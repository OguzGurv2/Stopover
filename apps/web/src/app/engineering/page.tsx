import type { Metadata } from 'next';
import { EngineeringIndex } from '@/features/experiments/engineering-index';

export const metadata: Metadata = {
  title: 'Engineering',
  description: 'Experimentation and reliability dashboards for the Stopover demo.',
};

export default function EngineeringPage() {
  return <EngineeringIndex />;
}
