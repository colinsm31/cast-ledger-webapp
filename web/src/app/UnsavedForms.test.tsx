// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { BackProvider, useHasUnsavedChanges, useUnsavedChanges } from './BackContext';

function Form({ name }: { name: string }) {
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);
  return <button onClick={() => setDirty(!dirty)}>{name}</button>;
}
const Unsaved = () => <p>{useHasUnsavedChanges() ? 'unsaved' : 'clean'}</p>;
afterEach(cleanup);

it('asks before leaving while any form on the page has unsaved edits', () => {
  render(<BackProvider><Form name="one" /><Form name="two" /><Unsaved /></BackProvider>);
  expect(screen.getByText('clean')).toBeTruthy();
  fireEvent.click(screen.getByText('one'));
  fireEvent.click(screen.getByText('two'));
  fireEvent.click(screen.getByText('two'));
  expect(screen.getByText('unsaved')).toBeTruthy();
  fireEvent.click(screen.getByText('one'));
  expect(screen.getByText('clean')).toBeTruthy();
});
