import type { Tool } from '../../lib/types';
import { toolGuide } from '../../lib/seo';

export function ToolGuide({ tool }: { tool: Tool }) {
  const { steps, faq } = toolGuide(tool);
  return (
    <section className="mx-auto mt-20 max-w-3xl">
      <h2 className="text-2xl">How to use {tool.title}</h2>
      <ol className="mt-5 space-y-4">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marker font-display font-bold text-marker-ink">{i + 1}</span>
            <span className="pt-1">{step}</span>
          </li>
        ))}
      </ol>
      <h2 className="mt-12 text-2xl">Questions</h2>
      <dl className="card mt-5 divide-y divide-line">
        {faq.map(([q, a]) => (
          <div key={q} className="px-5 py-4">
            <dt className="font-bold">{q}</dt>
            <dd className="mt-1 max-w-[68ch] text-sm leading-relaxed text-muted">{a}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
