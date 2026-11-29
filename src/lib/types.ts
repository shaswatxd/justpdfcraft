import type { LucideIcon } from 'lucide-react';

export type CategoryId =
  | 'organize'
  | 'optimize'
  | 'convert-to-pdf'
  | 'convert-from-pdf'
  | 'edit'
  | 'security';

export interface InputFile {
  id: string;
  file: File;
  name: string;
  size: number;
  pageCount?: number;
  encrypted?: boolean;
  rotation: number;
  thumbnail?: string;
}

export interface Output {
  name: string;
  blob: Blob;
}

export interface Stat {
  label: string;
  value: string;
}

export interface RunResult {
  outputs: Output[];
  /** Short plain-language remark shown on the result screen. */
  note?: string;
  stats?: Stat[];
}

export type Options = Record<string, any>;

export interface RunContext {
  files: InputFile[];
  options: Options;
  /** Workspace-specific payload (page order, annotations, form values ...). */
  data?: any;
  progress: (percent: number, message: string) => void;
}

export type Engine = (ctx: RunContext) => Promise<RunResult>;

export interface Choice {
  value: string | number;
  label: string;
  hint?: string;
}

export interface Field {
  key: string;
  label: string;
  type:
    | 'segmented'
    | 'cards'
    | 'select'
    | 'text'
    | 'textarea'
    | 'number'
    | 'slider'
    | 'color'
    | 'toggle'
    | 'password'
    | 'position';
  default: any;
  choices?: Choice[];
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  placeholder?: string;
  help?: string;
  showIf?: (o: Options) => boolean;
}

export type WorkspaceKind =
  | 'files'
  | 'select-pages'
  | 'organize'
  | 'editor'
  | 'compare'
  | 'forms'
  | 'metadata'
  | 'studio';

export interface Tool {
  id: string;
  title: string;
  description: string;
  category: CategoryId;
  icon: LucideIcon;
  keywords: string;
  badge?: 'Popular' | 'New';
  accept: string;
  /** Accepts several files that are combined by the engine. */
  multiple?: boolean;
  /** Accepts several files and runs the engine once per file. */
  batch?: boolean;
  minFiles?: number;
  workspace?: WorkspaceKind;
  /** Show a live preview of the first page. */
  preview?: boolean;
  /** Option key that receives the visual page selection. */
  pagesKey?: string;
  /** Offer webcam capture next to the file picker. */
  camera?: boolean;
  action: string;
  fields?: Field[];
  /** Returns a message when the run button should stay disabled. */
  validate?: (o: Options, files: InputFile[], data: any) => string | null;
  load?: () => Promise<Engine>;
}
