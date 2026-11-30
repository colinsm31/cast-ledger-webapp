// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFieldScanCatcher, withoutScannedCode } from './useFieldScanCatcher';

afterEach(cleanup);

function QtyBox({ onScan, onEnter }: { onScan: (code: string) => void; onEnter: () => void }) {
  const [text, setText] = useState('');
  const catchScan = useFieldScanCatcher(onScan);
  return (
    <input
      aria-label="qty"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (catchScan(e, text, setText)) return;
        if (e.key === 'Enter') onEnter();
      }}
    />
  );
}

/** Types each key (with its character landing in the box) `gap` ms apart, then Enter. */
function typeKeys(input: HTMLInputElement, text: string, gap: number) {
  let value = input.value;
  [...text, 'Enter'].forEach((key, i) => {
    fireEvent.keyDown(input, { key, timeStamp: 1000 + i * gap });
    if (key !== 'Enter') {
      value += key;
      fireEvent.change(input, { target: { value } });
    }
  });
}

describe('withoutScannedCode', () => {
  it('takes the scanned code back off the end of what was typed', () => {
    expect(withoutScannedCode('3400000000001', '400000000001')).toBe('3');
    expect(withoutScannedCode('400000000001', '400000000001')).toBe('');
    expect(withoutScannedCode('12', '400000000001')).toBe('12');
  });
});

describe('useFieldScanCatcher', () => {
  it('hands a scanner burst over and puts the box back', () => {
    const onScan = vi.fn();
    const onEnter = vi.fn();
    render(<QtyBox onScan={onScan} onEnter={onEnter} />);
    const input = screen.getByLabelText('qty') as HTMLInputElement;
    typeKeys(input, '400000000001', 5);
    expect(onScan).toHaveBeenCalledWith('400000000001');
    expect(onEnter).not.toHaveBeenCalled();
    expect(input.value).toBe('');
  });

  it('leaves normal typing alone', () => {
    const onScan = vi.fn();
    const onEnter = vi.fn();
    render(<QtyBox onScan={onScan} onEnter={onEnter} />);
    const input = screen.getByLabelText('qty') as HTMLInputElement;
    typeKeys(input, '12', 250);
    expect(onScan).not.toHaveBeenCalled();
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('12');
  });
});
