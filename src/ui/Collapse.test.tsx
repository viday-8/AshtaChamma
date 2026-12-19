import { fireEvent, render, screen } from '@testing-library/react';
import { Collapse } from './Collapse';

describe('Collapse', () => {
  it('starts open or closed as asked, and a click toggles it', () => {
    render(
      <>
        <Collapse title="First" defaultOpen>one</Collapse>
        <Collapse title="Second">two</Collapse>
      </>,
    );
    const first = screen.getByRole('button', { name: /First/ });
    const second = screen.getByRole('button', { name: /Second/ });
    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(second).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(second);
    expect(second).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(first);
    expect(first).toHaveAttribute('aria-expanded', 'false');
  });
});
