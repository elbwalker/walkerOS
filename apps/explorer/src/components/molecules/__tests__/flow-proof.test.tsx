import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { FlowProof } from '../flow-proof';
import { proofRows, type ProofRow } from '../flow-map/fromFlow';
import { keepBroken } from '../__stories__/recipes';

const rows = proofRows(keepBroken.flow, 'server');

describe('FlowProof', () => {
  it('shows each nested entity of an event with its data', () => {
    const { getAllByText } = render(<FlowProof rows={rows} />);
    expect(
      getAllByText(
        'product id: "SKU-1", name: "Trail Runner", price: 129.9, quantity: 1',
      ),
    ).toHaveLength(3);
  });

  it('shows a nested entity without an entity name by its data alone', () => {
    const row: ProofRow = {
      exampleName: 'unnamed',
      title: 'An entity without a name',
      event: { name: 'order complete', nested: [{ data: { id: 'SKU-1' } }] },
      cells: [],
    };
    const { container, getByText } = render(<FlowProof rows={[row]} />);
    expect(getByText('id: "SKU-1"')).toBeTruthy();
    expect(container.textContent).not.toContain('undefined');
  });

  it("opens the first row's first outcome without a click", () => {
    const { container } = render(<FlowProof rows={rows} />);
    const [validate] = container.querySelectorAll('.elb-flow-proof-cell');
    expect(validate.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelectorAll('.elb-flow-proof-open')).toHaveLength(1);
  });

  it('says what a step did once, in its cell, not again in the open example', () => {
    const { getAllByText } = render(<FlowProof rows={rows} />);
    const description = rows[0].cells[0].description;
    expect(description).not.toBe('');
    expect(getAllByText(description)).toHaveLength(1);
  });

  it('closes the open outcome on a click', () => {
    const { container } = render(<FlowProof rows={rows} />);
    fireEvent.click(container.querySelectorAll('.elb-flow-proof-cell')[0]);
    expect(container.querySelectorAll('.elb-flow-proof-open')).toHaveLength(0);
  });
});
