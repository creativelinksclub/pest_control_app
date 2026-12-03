import { Camera, Check, ClipboardCheck, Flag, Play } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface StepState {
  label: string
  done: boolean
  icon: LucideIcon
}

/** Horizontal progress tracker for the worker's job flow. The current step is highlighted in green. */
export function JobSteps({ before, started, after, report, finished }: { before: boolean; started: boolean; after: boolean; report: boolean; finished: boolean }) {
  const steps: StepState[] = [
    { label: 'Before photos', done: before, icon: Camera },
    { label: 'Start job', done: started, icon: Play },
    { label: 'After photos', done: after, icon: Camera },
    { label: 'Service report', done: report, icon: ClipboardCheck },
    { label: 'Complete', done: finished, icon: Flag },
  ]
  const current = steps.findIndex((s) => !s.done)
  return (
    <nav aria-label="Job progress" className="card px-3 py-4" data-testid="job-steps">
      <ol className="flex items-start">
        {steps.map((s, i) => {
          const isCurrent = i === current
          const Icon = s.icon
          return (
            <li key={s.label} className="relative flex flex-1 flex-col items-center text-center" aria-current={isCurrent ? 'step' : undefined}>
              {i > 0 && <span className={`absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2 ${steps[i - 1].done ? 'bg-brand' : 'bg-slate-200'}`} aria-hidden="true" />}
              <span
                className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 transition ${
                  s.done ? 'border-brand bg-brand text-white' : isCurrent ? 'border-brand bg-white text-brand ring-4 ring-brand/15' : 'border-slate-200 bg-white text-slate-400'
                }`}
              >
                {s.done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
              </span>
              <span className={`mt-1.5 text-[10.5px] font-semibold leading-tight ${s.done || isCurrent ? 'text-ink' : 'text-muted'}`}>{s.label}</span>
              <span className="sr-only">{s.done ? ' (done)' : isCurrent ? ' (current step)' : ' (to do)'}</span>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
