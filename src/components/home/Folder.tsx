import type { Tool } from '../../lib/types';
import { ToolCard } from './ToolCard';

/** A group of tools drawn as a file folder with a labelled tab. */
export function Folder({
  id,
  name,
  note,
  color,
  ink = '#ffffff',
  tools,
}: {
  id?: string;
  name: string;
  note?: string;
  color: string;
  ink?: string;
  tools: Tool[];
}) {
  return (
    <section id={id} className="scroll-mt-20">
      <div className="flex flex-wrap items-end gap-x-4">
        <h2 className="rounded-t-xl px-5 pb-1.5 pt-2 text-base" style={{ background: color, color: ink }}>
          {name}
        </h2>
        {note && <p className="pb-1.5 text-sm text-muted">{note}</p>}
      </div>
      <div className="grid gap-x-3 gap-y-1 rounded-b-2xl rounded-tr-2xl border border-t-[3px] border-line bg-surface p-2 sm:grid-cols-2 xl:grid-cols-3" style={{ borderTopColor: color }}>
        {tools.map((t) => (
          <ToolCard key={t.id} tool={t} />
        ))}
      </div>
    </section>
  );
}
