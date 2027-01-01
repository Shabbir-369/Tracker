import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TrackerProvider } from '../data/Repository';
import { PlanPage } from '../pages/PlanPage';
import { DsaPage } from '../pages/DsaPage';
import { parsePlanDocx } from '../../scripts/lib/docxParser.mjs';

const DOCX_PATH = resolve(process.cwd(), 'Plan, 2027.docx');

function harvestLinksInElement(el: HTMLElement): { anchorText: string; url: string }[] {
  return Array.from(el.querySelectorAll('a[href]')).map((a) => ({
    anchorText: (a.textContent ?? '').replace(/\s+/g, ' ').trim(),
    url: (a.getAttribute('href') ?? '').trim()
  }));
}

describe('Part 3: Complete Plan UI Coverage (101 Blocks & 600 Ordered Links) & Full DSA Access', () => {
  it('renders every non-blank source block B000..B100 and exact 600 ordered (anchorText, url) hyperlink pairs inside PlanPage', async () => {
    const doc = await parsePlanDocx(DOCX_PATH);
    const { container } = render(<PlanPage />);

    const renderedTextChunks: string[] = [];
    const harvestText = () => {
      renderedTextChunks.push((container.textContent ?? '').replace(/\s+/g, ' ').trim());
    };

    // 1. Overview & Calendar (B005 has 1 link)
    harvestText();
    const b005Links = harvestLinksInElement(container);

    // 2. Weekly & Monthly
    fireEvent.click(screen.getByRole('tab', { name: 'Weekly & Monthly' }));
    harvestText();

    // 3. DSA (Jan 74 -> Feb 76 -> Mar-Apr 175 -> May-Aug 175)
    fireEvent.click(screen.getByRole('tab', { name: 'DSA (450 + 50)' }));
    harvestText();
    const janLinks = harvestLinksInElement(container);

    fireEvent.click(screen.getByRole('button', { name: 'Feb (76)' }));
    harvestText();
    const febLinks = harvestLinksInElement(container);

    fireEvent.click(screen.getByRole('button', { name: 'Mar–Apr (175)' }));
    harvestText();
    const marAprLinks = harvestLinksInElement(container);

    fireEvent.click(screen.getByRole('button', { name: 'May–Aug (125+50)' }));
    harvestText();
    const mayAugLinks = harvestLinksInElement(container);

    // 4. Core CS & Design (B033 SysDesign 37 links + B095..B100 Tool/CoreCS 20 links)
    fireEvent.click(screen.getByRole('tab', { name: 'Core CS & Design' }));
    harvestText();
    const sysDesignHeading = screen.getByRole('heading', { name: /System design: exact list/ });
    const sysDesignLinks = harvestLinksInElement(sysDesignHeading.closest('section')!);
    const coreToolHeading = screen.getByRole('heading', { name: 'Core CS and tool links' });
    const coreToolLinks = harvestLinksInElement(coreToolHeading.closest('section')!);

    // 5. Recording & Aptitude (B092 Aptitude links 32)
    fireEvent.click(screen.getByRole('tab', { name: 'Recording & Aptitude' }));
    harvestText();
    const aptLinks = harvestLinksInElement(container);

    // 6. Prep, Outreach & Skills (B063 Where to apply 10 links)
    fireEvent.click(screen.getByRole('tab', { name: 'Prep, Outreach & Skills' }));
    harvestText();
    const outreachHeading = screen.getByRole('heading', { name: 'Applications and outreach' });
    const portalLinks = harvestLinksInElement(outreachHeading.closest('section')!);

    // 7. Source Discrepancies
    fireEvent.click(screen.getByRole('tab', { name: 'Source Discrepancies' }));
    harvestText();

    // Verify all 101 source blocks text verbatim
    const combinedText = renderedTextChunks.join(' || ');
    for (const block of doc.blocks) {
      if (block.blockIndex === 56) {
        expect(combinedText).toContain('Blank 10×2 Table (B056, Page 7)');
        continue;
      }
      if (block.type === 'paragraph') {
        expect(combinedText, `Missing paragraph ${block.blockId}`).toContain(block.text);
      } else {
        for (let r = 0; r < block.rows.length; r++) {
          for (let c = 0; c < block.rows[r]!.length; c++) {
            const txt = block.rows[r]![c]!.text;
            if (!txt) continue;
            expect(combinedText, `Missing ${block.blockId} R${r}C${c}`).toContain(txt);
          }
        }
      }
    }

    // Assemble rendered links in exact canonical block order (B005 -> B033 -> B063 -> B076 -> B080 -> B083 -> B085 -> B092 -> B095..100)
    const renderedOrderedPairs = [
      ...b005Links,
      ...sysDesignLinks,
      ...portalLinks,
      ...janLinks,
      ...febLinks,
      ...marAprLinks,
      ...mayAugLinks,
      ...aptLinks,
      ...coreToolLinks
    ];

    const expectedOrderedPairs = doc.orderedHyperlinks.map((h) => ({
      anchorText: h.anchorText,
      url: h.normalizedUrl
    }));

    expect(renderedOrderedPairs).toHaveLength(600);
    expect(renderedOrderedPairs).toEqual(expectedOrderedPairs);
  });

  it('makes all 500 scheduled DSA entries accessible without searching via Load More / Show All', () => {
    render(
      <TrackerProvider>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <DsaPage />
        </MemoryRouter>
      </TrackerProvider>
    );

    expect(screen.getByText(/Showing 100 of 500 scheduled items/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Load next 100 (400 remaining)' }));
    expect(screen.getByText(/Showing 200 of 500 scheduled items/)).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Show all 500' }));
    expect(screen.getByText(/Showing 500 of 500 scheduled items/)).toBeVisible();

    const table = screen.getByRole('table');
    expect(within(table).getAllByText('LC 1856').length).toBeGreaterThanOrEqual(1);
    expect(within(table).getAllByText('LC 136').length).toBeGreaterThanOrEqual(1);
  }, 15000);
});
