import type { DirectionId, SiteStyle } from './model';
import { DIRECTION_IDS } from './model';
import { htmlSiteFiles } from './genHtml';

export type { DirectionId };
export { DIRECTION_IDS };

export interface DesignDirection {
  id: DirectionId;
  name: string;
  /** What structurally changes — shown in the picker so the choice is informed. */
  blurb: string;
  traits: string[];
  /** Style defaults applied when this direction is chosen (accent / theme / nav stay as they are). */
  defaults: { font: SiteStyle['font']; corners: SiteStyle['corners'] };
}

export const DIRECTIONS: DesignDirection[] = [
  {
    id: 'minimal',
    name: 'Modern minimal',
    blurb: 'Clean centred layout, airy whitespace, soft depth, pill buttons.',
    traits: ['System sans', 'Rounded cards', 'Soft shadows'],
    defaults: { font: 'sans', corners: 'rounded' },
  },
  {
    id: 'editorial',
    name: 'Editorial',
    blurb: 'Magazine style: left-aligned serif headlines, hairline rules, uppercase buttons, narrow text measure.',
    traits: ['Serif display', 'Sharp corners', 'Rules & eyebrows'],
    defaults: { font: 'serif', corners: 'sharp' },
  },
  {
    id: 'bold',
    name: 'Bold block',
    blurb: 'Poster energy: extra-heavy headings, thick borders, hard offset shadows, blocky uppercase buttons.',
    traits: ['900-weight type', '2px borders', 'Hard shadows'],
    defaults: { font: 'sans', corners: 'sharp' },
  },
  {
    id: 'soft',
    name: 'Soft & friendly',
    blurb: 'Fully rounded shapes, borderless floating cards, a gentle accent wash, large soft shadows.',
    traits: ['22px+ radii', 'Pastel wash', 'Floating cards'],
    defaults: { font: 'sans', corners: 'rounded' },
  },
];

export const DEFAULT_DIRECTION: DirectionId = 'minimal';

export const directionOf = (style: SiteStyle): DirectionId =>
  DIRECTION_IDS.includes(style.direction as DirectionId) ? (style.direction as DirectionId) : DEFAULT_DIRECTION;

/** Switches the structural direction, applying its font/corner identity. Accent, theme and nav stay. */
export function applyDirection(style: SiteStyle, id: DirectionId): SiteStyle {
  const d = DIRECTIONS.find((x) => x.id === id) ?? DIRECTIONS[0];
  return { ...style, direction: d.id, font: d.defaults.font, corners: d.defaults.corners };
}

/** A self-contained HTML document of the plan in a given direction — used by the picker's live previews. */
export function previewSrcDoc(plan: SitePlanWithStyle, id: DirectionId): string {
  const files = htmlSiteFiles({ ...plan, style: applyDirection(plan.style, id) });
  return files['index.html']
    .replace('<link rel="stylesheet" href="styles.css">', `<style>\n${files['styles.css']}\n</style>`)
    .replace('<script src="app.js" defer></script>', `<script>\n${files['app.js']}\n</script>`);
}

type SitePlanWithStyle = Parameters<typeof htmlSiteFiles>[0];
