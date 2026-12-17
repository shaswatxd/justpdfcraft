/** All positions are fractions (0..1) of the page as displayed, origin top-left. */
interface Base {
  id: string;
  page: number;
  allPages?: boolean;
}

export type Annotation = Base &
  (
    | { type: 'text'; x: number; y: number; text: string; size: number; color: string; bold?: boolean }
    | { type: 'image'; x: number; y: number; w: number; h: number; src: string }
    | { type: 'highlight' | 'whiteout' | 'redact'; x: number; y: number; w: number; h: number; color: string }
    | { type: 'rect'; x: number; y: number; w: number; h: number; color: string; size: number }
    | { type: 'draw'; points: [number, number][]; color: string; size: number }
    | {
        type: 'field';
        x: number;
        y: number;
        w: number;
        h: number;
        field: FieldKind;
        name: string;
        multiline?: boolean;
        required?: boolean;
        /** Dropdown choices, one per line. */
        choices?: string;
      }
  );

export type FieldKind = 'text' | 'checkbox' | 'dropdown';
