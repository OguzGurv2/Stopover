'use client';

import type { MetricSource } from '@stopover/contracts';
import { SelectField } from '@stopover/ui';
import { duration, ms, SERVICE_LABEL } from '../copy';
import {
  SLO_SERVICES,
  WINDOW_DAYS,
  type EvaluationFrame,
  type SliKind,
  type SloService,
  type SloSettings,
  type SloView,
} from '../model';
import { SourceTag } from '../components/parts';
import { SloCard } from './slo-card';

/** The window control, in the filter row above everything it scopes. */
export function WindowControl({
  settings,
  onChange,
  note,
}: {
  settings: SloSettings;
  onChange: (next: SloSettings) => void;
  note?: string;
}) {
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <SelectField
        label="SLO window"
        fieldClassName="w-40"
        value={String(settings.windowDays)}
        options={WINDOW_DAYS.map((d) => ({ value: String(d), label: `${d} days` }))}
        onChange={(event) => onChange({ ...settings, windowDays: Number(event.target.value) })}
      />
      {note ? <p className="max-w-[60ch] pb-2.5 text-sm text-slate">{note}</p> : null}
    </div>
  );
}

/** Search and reservations, availability beside latency, each with its own objective. */
export function SloGrid({
  views,
  frame,
  source,
  settings,
  onChange,
}: {
  views: readonly SloView[];
  frame: EvaluationFrame;
  source: MetricSource;
  settings: SloSettings;
  onChange: (next: SloSettings) => void;
}) {
  const setTarget = (service: SloService, kind: SliKind, target: number) =>
    onChange({
      ...settings,
      targets: { ...settings.targets, [service]: { ...settings.targets[service], [kind]: target } },
    });
  return (
    <div className="space-y-6">
      {SLO_SERVICES.map((service) => {
        const serviceViews = views.filter((v) => v.service === service);
        if (serviceViews.length === 0) return null;
        return (
          <section key={service} aria-labelledby={`slo-${service}-${source}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 id={`slo-${service}-${source}`} className="display-tight text-2xl text-ink">
                {SERVICE_LABEL[service]} objectives
              </h3>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate">
                <span>
                  Over {duration(frame.windowMs)}
                  {serviceViews[1] ? `, latency threshold ${ms(serviceViews[1].thresholdMs)}` : ''}
                </span>
                <SourceTag source={source} />
              </div>
            </div>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              {serviceViews.map((view) => (
                <SloCard
                  key={view.kind}
                  view={view}
                  frame={frame}
                  onTargetChange={(target) => setTarget(service, view.kind, target)}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
