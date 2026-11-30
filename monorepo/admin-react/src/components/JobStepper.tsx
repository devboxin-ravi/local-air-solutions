/**
 * Job progress with the name and time of every step (Assigned → In progress). UI only.
 */

import { Check } from 'lucide-react';
import { DATE_FORMATS, TRACKING_STEPS } from '@/constants/ui';
import { cn, formatDateTime, formatWith, toYmd } from '@/lib/utils';

/** Time for today's steps, day + time for older ones. */
const stepTime = (at: string): string => (toYmd(new Date(at)) === toYmd(new Date()) ? formatWith(at, DATE_FORMATS.TIME) : `${formatWith(at, DATE_FORMATS.DAY_SHORT)}, ${formatWith(at, DATE_FORMATS.TIME)}`);

export const JobStepper = ({ status, steps }: { status: string; steps: Array<{ status: string; at: string | null }> }) => {
  const current = TRACKING_STEPS.findIndex((s) => s.status === status);
  return (
    <ol className="flex min-w-[470px]" aria-label={`Progress: ${TRACKING_STEPS[current]?.label ?? status}`}>
      {TRACKING_STEPS.map((step, i) => {
        const at = steps.find((s) => s.status === step.status)?.at;
        const done = i < current;
        const active = i === current;
        return (
          <li key={step.status} className="relative flex flex-1 flex-col items-center text-center" aria-current={active ? 'step' : undefined}>
            {i > 0 && <span className={cn('absolute right-1/2 top-[9px] h-0.5 w-full', i <= current ? 'bg-brand-green-500' : 'bg-slate-200')} aria-hidden />}
            <span
              className={cn(
                'relative z-10 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-white',
                done && 'bg-brand-green-500 text-white',
                active && 'bg-brand-blue text-white',
                !done && !active && 'bg-slate-200',
              )}
            >
              {active && <span className="absolute inset-0 animate-ping rounded-full bg-brand-blue/40 motion-reduce:hidden" aria-hidden />}
              {done ? <Check className="h-3 w-3" strokeWidth={3} /> : active && <span className="relative h-2 w-2 rounded-full bg-white" />}
            </span>
            <span className={cn('mt-1.5 whitespace-nowrap text-[11.5px] font-semibold', active ? 'text-brand-blue' : done ? 'text-brand-navy' : 'text-slate-400')}>{step.label}</span>
            <span className="num whitespace-nowrap text-[10.5px] text-muted-foreground" title={at ? formatDateTime(at) : undefined}>
              {at ? stepTime(at) : '\u00a0'}
            </span>
          </li>
        );
      })}
    </ol>
  );
};
