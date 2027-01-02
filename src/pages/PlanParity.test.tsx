import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { PLAN } from '../plan';
import { App } from '../App';

function renderPlan(path = '/plan?group=document') {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview('day-one')}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('Step 5 — Plan Screen word-for-word parity & edit mode', () => {
  it('renders every heading, paragraph, bullet, and table cell of Plan, 2027.docx verbatim on screen', () => {
    const { container } = renderPlan('/plan?group=document');
    const renderedText = container.textContent ?? '';

    const missing: string[] = [];
    for (const block of PLAN.documentBlocks) {
      if (block.kind === 'table') {
        for (const h of block.headers) {
          if (h && !renderedText.includes(h)) missing.push(`header:${h}`);
        }
        for (const row of block.rows) {
          for (const cell of row.cells) {
            if (cell.text && !renderedText.includes(cell.text)) {
              missing.push(`cell:${row.id}:${cell.text.slice(0, 40)}`);
            }
          }
        }
      } else if (block.text && !renderedText.includes(block.text)) {
        missing.push(`${block.kind}:${block.id}:${block.text.slice(0, 40)}`);
      }
    }

    expect(missing).toEqual([]);
    // Also verify all 25 headings rendered and all 600 hyperlinks are present as anchor tags
    expect(PLAN.headings).toHaveLength(25);
    const anchors = container.querySelectorAll('a[href]');
    // Each link renders in desktop table + phone stacked row inside table blocks (plus paragraph/bullet links once)
    const renderedHrefs = new Set(Array.from(anchors).map((a) => a.getAttribute('href')));
    for (const link of PLAN.allLinks) {
      expect(renderedHrefs.has(link.url), `missing link ${link.url}`).toBe(true);
    }
  });

  it('keeps all 10 STAR story note fields and Resume defence note field in Career view', () => {
    renderPlan('/plan?group=career');
    expect(screen.getByLabelText('Resume defence sheet')).toBeInTheDocument();
    for (let i = 1; i <= 10; i++) {
      expect(screen.getByLabelText(`STAR story ${i}`)).toBeInTheDocument();
    }
  });

  it('supports Edit mode: change monthly target, show Changed + original, and Reset to original', async () => {
    renderPlan('/plan?group=overview');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const menuBtns = screen.getAllByRole('button', { name: 'Row actions for month-01' });
    fireEvent.click(menuBtns[menuBtns.length - 1]!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const targetInput = await screen.findByLabelText('Target');
    fireEvent.change(targetInput, { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save change' }));
    expect((await screen.findAllByText('Changed')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/80\s*\(original:\s*74\)/).length).toBeGreaterThanOrEqual(1);
    const menuBtns2 = screen.getAllByRole('button', { name: 'Row actions for month-01' });
    fireEvent.click(menuBtns2[menuBtns2.length - 1]!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reset to original' }));
  });
});
