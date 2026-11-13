import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { ToolDefinition, ToolId } from '../../types/pdf';
import { ToolIcon } from '../common/ToolIcon';

interface ToolCardProps {
  tool: ToolDefinition;
  onSelect: (id: ToolId) => void;
}

export const ToolCard: React.FC<ToolCardProps> = ({ tool, onSelect }) => {
  return (
    <button
      type="button"
      onClick={() => onSelect(tool.id)}
      className="group relative text-left bg-white border border-slate-200/90 hover:border-indigo-200 rounded-xl p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col justify-between focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
    >
      <div>
        <div className="flex items-start justify-between gap-3 mb-3.5">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center border border-slate-100 group-hover:scale-105 transition-transform"
            style={{ backgroundColor: `${tool.color}12` }}
          >
            <ToolIcon
              name={tool.iconName}
              size={20}
              color={tool.color}
              strokeWidth={1.9}
            />
          </div>

          <div className="flex items-center gap-1.5">
            {tool.badge && (
              <span
                className={`px-2 py-0.5 text-[11px] font-medium rounded-md border ${
                  tool.badge === 'Popular'
                    ? 'bg-blue-50 text-blue-700 border-blue-200/80'
                    : tool.badge === 'New'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                    : 'bg-amber-50 text-amber-700 border-amber-200/80'
                }`}
              >
                {tool.badge}
              </span>
            )}
            <div className="text-slate-300 group-hover:text-indigo-500 transition-colors p-1">
              <ArrowUpRight
                size={15}
                className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              />
            </div>
          </div>
        </div>

        <h3 className="text-sm sm:text-base font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors">
          {tool.title}
        </h3>
        <p className="mt-1 text-xs text-slate-500 leading-relaxed line-clamp-2">
          {tool.description}
        </p>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
        <span className="font-medium text-slate-500 capitalize">
          {tool.category.replace(/-/g, ' ')}
        </span>
        <span className="font-medium text-indigo-600 opacity-0 group-hover:opacity-100 transition-opacity">
          Open tool →
        </span>
      </div>
    </button>
  );
};
