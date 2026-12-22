// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let hasSeveral = false;
vi.mock('../../app/StoreContext', () => ({
  useStore: () => ({ store: { name: 'Main store' }, hasSeveral }),
}));
const { ReadyTemplateFields } = await import('./ReadyTemplateFields');

afterEach(cleanup);

describe('ReadyTemplateFields', () => {
  it('previews the messages with example values and the shop name', () => {
    render(
      <ReadyTemplateFields
        subject="Ready at {shop_name}"
        emailBody="Hi {first_name}"
        smsBody="Hi {first_name}, {racquet} is ready"
        shopName="Ace"
        linksOn
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Ready at Ace')).toBeTruthy();
    expect(screen.getByText('Hi Sam')).toBeTruthy();
    expect(screen.getByText(/Hi Sam, Wilson Blade 98 is ready/)).toBeTruthy();
  });

  it('warns about a placeholder it won\'t fill and a long text', () => {
    render(
      <ReadyTemplateFields subject="x" emailBody="{firstname}" smsBody={'y'.repeat(200)} shopName="" linksOn onChange={vi.fn()} />,
    );
    expect(screen.getByText(/sent as typed: \{firstname\}/)).toBeTruthy();
    expect(screen.getByText(/sent as 2 texts/)).toBeTruthy();
  });

  it('fills the job link, or leaves its line out while links are off', () => {
    const { rerender } = render(
      <ReadyTemplateFields subject="x" emailBody={'Hi\nJob status: {status_link}\nBye'} smsBody="Track: {status_link}" shopName="" linksOn onChange={vi.fn()} />,
    );
    expect(screen.getByText(/Job status: https:\/\/shop\.example\.com\/status\//, { selector: 'p' })).toBeTruthy();
    rerender(
      <ReadyTemplateFields subject="x" emailBody={'Hi\nJob status: {status_link}\nBye'} smsBody="Track: {status_link}" shopName="" linksOn={false} onChange={vi.fn()} />,
    );
    expect(screen.queryByText(/Job status/, { selector: 'p' })).toBeNull();
    expect(screen.getByText(/^Hi\s*Bye$/, { selector: 'p' })).toBeTruthy();
    expect(screen.getByText(/links are off, so a line with \{status_link\} is left out/)).toBeTruthy();
    expect(screen.getByText(/0 characters/)).toBeTruthy();
  });

  it('offers {store} only to a shop with several stores, and fills it', () => {
    const show = () =>
      render(<ReadyTemplateFields subject="Ready at {store}" emailBody="b" smsBody="c" shopName="" linksOn onChange={vi.fn()} />);
    show();
    expect(screen.queryByText(/You can use .*\{store\}/)).toBeNull();
    cleanup();
    hasSeveral = true;
    show();
    expect(screen.getByText(/You can use .*\{store\}/)).toBeTruthy();
    expect(screen.getByText('Ready at Main store')).toBeTruthy();
    expect(screen.queryByText(/sent as typed/)).toBeNull();
    hasSeveral = false;
  });

  it('reports edits', () => {
    const onChange = vi.fn();
    render(<ReadyTemplateFields subject="a" emailBody="b" smsBody="c" shopName="" linksOn onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Text message'), { target: { value: 'New' } });
    expect(onChange).toHaveBeenCalledWith({ readySmsBody: 'New' });
    fireEvent.change(screen.getByLabelText('Email subject'), { target: { value: 'S' } });
    expect(onChange).toHaveBeenCalledWith({ readyEmailSubject: 'S' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'E' } });
    expect(onChange).toHaveBeenCalledWith({ readyEmailBody: 'E' });
  });
});
