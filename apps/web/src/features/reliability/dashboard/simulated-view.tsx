'use client';

import type { SimulatedHistory } from '@stopover/domain';
import { SelectField } from '@stopover/ui';
import { useMemo, useState } from 'react';
import { BurnDownChart, type ChartIncident } from '../charts/burn-down-chart';
import { amount, burn, count, day, dayTime, duration, percent, SERVICE_LABEL } from '../copy';
import {
  alertLog,
  burnDown,
  evaluateSlos,
  plateFor,
  simulatedFrame,
  sloName,
  SLI_KINDS,
  SLO_SERVICES,
  type SliKind,
  type SloService,
  type SloSettings,
} from '../model';
import { Panel, ScrollArea, tableClass, tdClass, thClass } from '../components/parts';
import { SloGrid, WindowControl } from '../slo/slo-grid';
import { AlertPlate, ReservationFailures, ServiceTable } from './summary';

export const SIMULATION_SEED = 2811;

const SLO_OPTIONS = SLO_SERVICES.flatMap((service) =>
  SLI_KINDS.map((kind) => ({ value: `${service}:${kind}`, label: sloName({ service, kind }) })),
);

/**
 * A SIMULATED 28 days, so budget burn-down and burn-rate alerts can be seen over a real window.
 * Generated in this browser from a fixed seed when the tab opens; never blended with
 * measurements.
 */
export function SimulatedView({
  history,
  settings,
  onSettingsChange,
}: {
  history: SimulatedHistory;
  settings: SloSettings;
  onSettingsChange: (next: SloSettings) => void;
}) {
  const { snapshot, incidents } = history;
  const [selected, setSelected] = useState('reservations:availability');
  const [service, kind] = selected.split(':') as [SloService, SliKind];
  const target = settings.targets[service][kind];
  const { frame, views, curve, log } = useMemo(() => {
    const f = simulatedFrame(snapshot, settings);
    const byService = (svc: SloService) => snapshot.services.find((s) => s.service === svc)!;
    return {
      frame: f,
      views: evaluateSlos(snapshot, settings, f),
      curve: burnDown(byService(service), kind, settings.targets[service][kind], f),
      log: SLO_SERVICES.flatMap((svc) =>
        SLI_KINDS.flatMap((k) =>
          alertLog(byService(svc), k, settings.targets[svc][k], f, snapshot.bucketMs).map(
            (entry) => ({ ...entry, slo: sloName({ service: svc, kind: k }), svc, k }),
          ),
        ),
      ).sort((a, b) => a.firedAt - b.firedAt),
    };
  }, [snapshot, settings, service, kind]);
  const numbered: (ChartIncident & { service: SloService; sli: SliKind })[] = incidents.map(
    (incident, i) => ({
      number: i + 1,
      start: incident.start,
      end: incident.end,
      label: incident.label,
      service: incident.service as SloService,
      sli: incident.sli,
    }),
  );
  const visibleIncidents = numbered.filter(
    (i) => i.service === service && i.end > frame.windowStart,
  );
  const chartAlerts = log.filter((a) => a.svc === service && a.k === kind);
  const total = snapshot.services.reduce((n, s) => n + s.totals.requests, 0);
  const historyDays = Math.round((snapshot.to - snapshot.from) / 86_400_000);
  const left = curve.allowedBad > 0 ? 1 - curve.bad / curve.allowedBad : null;

  return (
    <div className="space-y-5">
      <div
        role="status"
        className="rounded-panel border border-rule bg-mist px-4 py-3 text-sm text-ink"
      >
        <p className="max-w-[90ch]">
          <span className="font-semibold">Simulated</span>: seed {history.seed}, {historyDays} days
          to {day(snapshot.to - 1)} at 5-minute resolution, {count(total)} synthetic requests for
          search and reservations, {incidents.length} scripted incidents.{' '}
          <span className="text-slate">
            Nothing here was measured. It exists to show budgets and alerts over a realistic window,
            which a few minutes of browsing cannot.
          </span>
        </p>
      </div>

      <AlertPlate plate={plateFor(views)} source="simulated" />
      <WindowControl
        settings={settings}
        onChange={onSettingsChange}
        note={
          settings.windowDays > historyDays
            ? `The history covers ${historyDays} days, so a ${settings.windowDays}-day window is evaluated over those ${historyDays}.`
            : `Evaluated at the end of the history, over its last ${settings.windowDays} days.`
        }
      />
      <SloGrid
        views={views}
        frame={frame}
        source="simulated"
        settings={settings}
        onChange={onSettingsChange}
      />

      <Panel
        title="Error budget burn-down"
        source="simulated"
        description={`Budget for the window: ${percent(1 - target, 1)} of ${count(curve.totalValid)} ${kind === 'latency' ? 'good requests may be slow' : 'requests may fail'}, that is ${amount(curve.allowedBad)}. ${amount(curve.bad)} ${kind === 'latency' ? 'were slow' : 'failed'}: ${left === null ? 'no data' : left <= 0 ? 'the budget ran out' : `${percent(left, 0)} left at the end`}.`}
        action={
          <SelectField
            label="Objective"
            hideLabel
            fieldClassName="w-60"
            value={selected}
            options={SLO_OPTIONS}
            onChange={(event) => setSelected(event.target.value)}
          />
        }
      >
        <BurnDownChart
          points={curve.points}
          from={frame.windowStart}
          to={frame.now}
          incidents={visibleIncidents}
          alerts={chartAlerts}
          summary={`${sloName({ service, kind })}, ${duration(frame.now - frame.windowStart)}. ${left === null ? '' : `${percent(left, 0)} of the budget left at the end.`} ${chartAlerts.length} alerts fired.`}
        />
        {visibleIncidents.length > 0 ? (
          <ol className="mt-4 space-y-1.5 text-sm">
            {visibleIncidents.map((incident) => (
              <li key={incident.number} className="flex gap-2.5">
                <span className="w-5 shrink-0 font-semibold text-ink tabular">
                  {incident.number}
                </span>
                <span className="text-ink">
                  {incident.label}.{' '}
                  <span className="text-slate">
                    {dayTime(incident.start)}, {duration(incident.end - incident.start)}; hits{' '}
                    {SERVICE_LABEL[incident.service].toLowerCase()} {incident.sli}.
                  </span>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 text-sm text-slate">No scripted incident affects this service.</p>
        )}
      </Panel>

      <Panel
        title="Alerts that fired"
        source="simulated"
        description="Every burn-rate alert across the four objectives, replayed every 5 minutes. Re-fires within a rule's short window are joined and counted as flaps: with little traffic a short window holds few requests, which makes alerts flap."
      >
        {log.length === 0 ? (
          <p className="text-sm text-slate">No alert fired in this window.</p>
        ) : (
          <ScrollArea label="Alert log table">
            <table className={tableClass}>
              <caption className="sr-only">Burn-rate alerts in the simulated window</caption>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    Fired
                  </th>
                  <th scope="col" className={thClass}>
                    Objective
                  </th>
                  <th scope="col" className={thClass}>
                    Rule
                  </th>
                  <th scope="col" className={thClass}>
                    Lasted
                  </th>
                  <th scope="col" className={thClass}>
                    Peak burn
                  </th>
                  <th scope="col" className={thClass}>
                    Flaps
                  </th>
                </tr>
              </thead>
              <tbody>
                {log.map((a) => (
                  <tr key={`${a.slo}-${a.ruleId}-${a.firedAt}`}>
                    <td className={tdClass}>{dayTime(a.firedAt)}</td>
                    <td className={tdClass}>{a.slo}</td>
                    <td className={tdClass}>
                      {a.label}, {a.severity}
                    </td>
                    <td className={tdClass}>
                      {a.resolvedAt === null ? 'still firing' : duration(a.resolvedAt - a.firedAt)}
                    </td>
                    <td className={tdClass}>{burn(a.peakBurnRate)}</td>
                    <td className={tdClass}>{a.flaps === 0 ? 'None' : count(a.flaps)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollArea>
        )}
      </Panel>

      <ServiceTable snapshot={snapshot} />
      <ReservationFailures failures={snapshot.reservationFailures} source="simulated" />
    </div>
  );
}
