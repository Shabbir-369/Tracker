import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PlanPage } from '../pages/PlanPage';
import { DsaPage } from '../pages/DsaPage';
import { parsePlanDocx } from '../../scripts/lib/docxParser.mjs';

const DOCX_PATH = resolve(process.cwd(), 'Plan, 2027.docx');

describe('Part 3: Complete Plan UI Coverage (101 Blocks & 600 Links) & Full DSA Access', () => {
  it('renders every non-blank source block B000..B100 and all 600 hyperlinks inside PlanPage UI tabs', async () => {
    const doc = await parsePlanDocx(DOCX_PATH);
    const { container } = render(<PlanPage />);

    const renderedTextChunks: string[] = [];
    const renderedHrefs: string[] = [];

    const harvestView = () => {
      renderedTextChunks.push((container.textContent ?? '').replace(/\s+/g, ' ').trim());
      container.querySelectorAll('a[href]').forEach((a) => {
        const href = a.getAttribute('href');
        if (href) renderedHrefs.push(href.trim());
      });
    };

    // Tab 1: Overview & Calendar
    harvestView();

    // Tab 2: Weekly & Monthly
    fireEvent.click(screen.getByRole('tab', { name: 'Weekly & Monthly' }));
    harvestView();

    // Tab 3: DSA (all 4 sub-tabs)
    fireEvent.click(screen.getByRole('tab', { name: 'DSA (450 + 50)' }));
    harvestView();
    fireEvent.click(screen.getByRole('button', { name: 'Feb (76)' }));
    harvestView();
    fireEvent.click(screen.getByRole('button', { name: 'Mar–Apr (175)' }));
    harvestView();
    fireEvent.click(screen.getByRole('button', { name: 'May–Aug (125+50)' }));
    harvestView();

    // Tab 4: Core CS & Design
    fireEvent.click(screen.getByRole('tab', { name: 'Core CS & Design' }));
    harvestView();

    // Tab 5: Recording & Aptitude
    fireEvent.click(screen.getByRole('tab', { name: 'Recording & Aptitude' }));
    harvestView();

    // Tab 6: Prep, Outreach & Skills
    fireEvent.click(screen.getByRole('tab', { name: 'Prep, Outreach & Skills' }));
    harvestView();

    // Tab 7: Source Discrepancies
    fireEvent.click(screen.getByRole('tab', { name: 'Source Discrepancies' }));
    harvestView();

    const combinedText = renderedTextChunks.join(' || ');
    const hrefSet = new Set(renderedHrefs);

    // 1. Verify every paragraph & table cell text from B000..B100 (except B056 blank layout table, verified explicitly)
    for (const block of doc.blocks) {
      if (block.blockIndex === 56) {
        expect(combinedText).toContain('Blank 10×2 Table (B056, Page 7)');
        continue;
      }
      if (block.type === 'paragraph') {
        expect(combinedText, `Missing paragraph ${block.blockId}`).toContain(block.text);
      } else {
        // Verify all data cells & headers render
        for (let r = 0; r < block.rows.length; r++) {
          for (let c = 0; c < block.rows[r]!.length; c++) {
            const txt = block.rows[r]![c]!.text;
            if (!txt) continue;
            expect(combinedText, `Missing ${block.blockId} R${r}C${c}`).toContain(txt);
          }
        }
      }
    }

    // 2. Verify every unique URL and all 600 link occurrences from DOCX appear across rendered <a> tags
    for (const linkTuple of doc.orderedHyperlinks) {
      expect(
        hrefSet.has(linkTuple.normalizedUrl),
        `Missing rendered link URL ${linkTuple.normalizedUrl} (${linkTuple.anchorText})`
      ).toBe(true);
    }
    expect(renderedHrefs.length).toBeGreaterThanOrEqual(600);
  });

  it('makes all 500 scheduled DSA entries accessible without searching via Load More / Show All', () => {
    render(<DsaPage />);

    expect(screen.getByText(/Showing 100 of 500 scheduled items/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 500' }));
    expect(screen.getByText(/Showing 500 of 500 scheduled items/)).toBeVisible();

    // Verify 450th problem and August 50th re-solve exist in the full list without search
    expect(screen.getAllByText('LC 1856').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('LC 136').length).toBeGreaterThanOrEqual(1);
  });
});
