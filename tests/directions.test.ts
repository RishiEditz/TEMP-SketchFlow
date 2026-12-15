// Design directions must be structurally different (not recoloured copies): each changes the
// generated CSS composition, applies its own style identity, previews live from the real plan,
// and round-trips safely through storage.
import { describe, expect, it } from 'vitest';
import { DIRECTIONS, DIRECTION_IDS, applyDirection, directionOf, previewSrcDoc } from '../src/engine/site/directions';
import { directionCss, siteCss } from '../src/engine/site/css';
import { coerceSitePlan, defaultStyle, type SitePlan } from '../src/engine/site/model';
import { planFromIdea } from '../src/engine/site/suggest';
import { htmlSiteFiles } from '../src/engine/site/genHtml';

const sample = (): SitePlan => planFromIdea('A website for my bakery called Sweet Crumbs with a menu and contact form', 'Sweet Crumbs');

describe('design directions', () => {
  it('covers four directions with distinct structural defaults', () => {
    expect(DIRECTIONS).toHaveLength(4);
    expect(DIRECTION_IDS).toEqual(['minimal', 'editorial', 'bold', 'soft']);
    const signatures = DIRECTIONS.map((d) => JSON.stringify(d.defaults));
    expect(new Set(signatures).size).toBeGreaterThanOrEqual(3);
  });

  it('applyDirection switches structure (font/corners) but keeps accent, theme and nav', () => {
    const st = { ...defaultStyle('website'), accent: '#16a34a', theme: 'dark' as const, nav: 'side' as const };
    const ed = applyDirection(st, 'editorial');
    expect(ed.direction).toBe('editorial');
    expect(ed.font).toBe('serif');
    expect(ed.corners).toBe('sharp');
    expect(ed.accent).toBe('#16a34a');
    expect(ed.theme).toBe('dark');
    expect(ed.nav).toBe('side');
    expect(directionOf(ed)).toBe('editorial');
    expect(directionOf(defaultStyle('website'))).toBe('minimal');
  });

  it('every direction changes the CSS structurally — all four styles differ beyond colour', () => {
    const plan = sample();
    const cssById = Object.fromEntries(DIRECTION_IDS.map((id) => [id, siteCss({ ...plan, style: applyDirection(plan.style, id) })]));
    // All four are pairwise different.
    const values = Object.values(cssById);
    expect(new Set(values).size).toBe(4);
    // Structural markers, not just tokens:
    expect(cssById.editorial).toContain('direction: editorial');
    expect(cssById.editorial).toContain('text-align: left');
    expect(cssById.editorial).toContain('text-transform: uppercase');
    expect(cssById.bold).toContain('direction: bold block');
    expect(cssById.bold).toContain('box-shadow: 4px 4px 0');
    expect(cssById.bold).toContain('font-weight: 900');
    expect(cssById.soft).toContain('direction: soft & friendly');
    expect(cssById.soft).toContain('border-radius: 28px');
    expect(cssById.minimal).not.toContain('── direction');
    // Editorial removes the glow the minimal hero relies on — composition differs.
    expect(cssById.editorial).toContain('.hero::before { display: none; }');
  });

  it('directionCss is additive and safe for every id (unknown → empty)', () => {
    expect(directionCss('minimal')).toBe('');
    expect(directionCss('editorial').length).toBeGreaterThan(200);
    expect(() => siteCss({ ...sample(), style: applyDirection(defaultStyle('website'), 'bold') })).not.toThrow();
  });

  it('html generation works in every direction and inlines a real preview document', () => {
    const plan = sample();
    for (const id of DIRECTION_IDS) {
      const files = htmlSiteFiles({ ...plan, style: applyDirection(plan.style, id) });
      expect(files['index.html']).toContain('<title>Sweet Crumbs</title>');
      if (id === 'minimal') expect(files['styles.css']).toContain('--accent');
      else expect(files['styles.css']).toContain(`direction: ${id === 'soft' ? 'soft & friendly' : id === 'bold' ? 'bold block' : id}`);
    }
    const doc = previewSrcDoc(plan, 'editorial');
    expect(doc).toContain('<style>');
    expect(doc).toContain('direction: editorial');
    expect(doc).toContain('<script>');
    expect(doc).not.toContain('href="styles.css"');
    expect(doc).not.toContain('src="app.js"');
    // The preview is the real page: nav, sections and behaviour config all present.
    expect(doc).toContain('data-page=');
    expect(doc).toContain('const PAGES');
  });

  it('coerceSitePlan keeps a valid direction and drops an unknown one', () => {
    const plan = sample();
    const withDir = { ...plan, style: { ...plan.style, direction: 'bold' as const } };
    expect(coerceSitePlan(JSON.parse(JSON.stringify(withDir)))!.style.direction).toBe('bold');
    const bad = { ...plan, style: { ...plan.style, direction: 'neon-70s' } };
    expect(coerceSitePlan(JSON.parse(JSON.stringify(bad)))!.style.direction).toBeUndefined();
  });
});
