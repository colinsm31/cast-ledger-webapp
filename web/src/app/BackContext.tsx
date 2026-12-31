import { createContext, useCallback, useContext, useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDialog } from '../components/Dialog';
import { opensElsewhere } from '../lib/links';

// Lets a page declare where its "Back" button should go — its logical parent in
// the cascade — instead of relying on browser history (which would return to a
// just-submitted form). Pages with no target fall back to history.
//
// A page with unsaved edits also says so here (useUnsavedChanges), so the Back
// button asks before leaving.
interface BackContextValue {
  target: string | null;
  setTarget: (t: string | null) => void;
  unsaved: boolean;
  /** Counts a form with unsaved edits; the returned function takes it off again. */
  addUnsaved: () => () => void;
}

const BackContext = createContext<BackContextValue>({
  target: null,
  setTarget: () => {},
  unsaved: false,
  addUnsaved: () => () => {},
});

export function BackProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<string | null>(null);
  // How many forms on the page have unsaved edits: one being clean mustn't
  // hide another that isn't (a transfer page can show two).
  const [unsavedForms, setUnsavedForms] = useState(0);
  const addUnsaved = useCallback(() => {
    setUnsavedForms((count) => count + 1);
    return () => setUnsavedForms((count) => count - 1);
  }, []);
  return (
    <BackContext.Provider value={{ target, setTarget, unsaved: unsavedForms > 0, addUnsaved }}>{children}</BackContext.Provider>
  );
}

/** Whether the screen showing has unsaved edits (useUnsavedChanges). */
// eslint-disable-next-line react-refresh/only-export-components
export function useHasUnsavedChanges(): boolean {
  return useContext(BackContext).unsaved;
}

// Declare this screen's parent path (or null to use history). Cleared on unmount.
export function useBack(target: string | null) {
  const { setTarget } = useContext(BackContext);
  useEffect(() => {
    setTarget(target);
    return () => setTarget(null);
  }, [target, setTarget]);
}

export function useBackTarget(): string | null {
  return useContext(BackContext).target;
}

/**
 * Asks "Leave without saving?"; resolves true to leave. Used by the shell's Back
 * button and by a page's own Done/Cancel buttons.
 */
export function useConfirmLeave(): () => Promise<boolean> {
  const { unsaved } = useContext(BackContext);
  const { confirm } = useDialog();
  return useCallback(async () => {
    if (!unsaved) return true;
    return confirm({
      title: 'Leave without saving?',
      message: "Your changes on this page haven't been saved.",
      confirmLabel: 'Leave',
      cancelLabel: 'Stay',
      tone: 'danger',
    });
  }, [unsaved, confirm]);
}

/**
 * Marks this page as having unsaved edits while `unsaved` is true: the Back
 * button and the page's own Done/Cancel (via useConfirmLeave) ask first, and the
 * browser asks before a reload or closing the tab. The header's links aren't
 * covered (the app's router can't hold a navigation).
 */
export function useUnsavedChanges(unsaved: boolean) {
  const { addUnsaved } = useContext(BackContext);
  useEffect(() => {
    if (!unsaved) return;
    const removeUnsaved = addUnsaved();
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older Safari asks only when returnValue is set.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      removeUnsaved();
    };
  }, [unsaved, addUnsaved]);
}

/**
 * For an in-page link: asks "Leave without saving?" when there are unsaved
 * edits, then follows it (4C review 2: links skipped the question). A click
 * that opens the link elsewhere (Cmd/Ctrl/Shift/Alt-click, middle click)
 * leaves this page as it is, so the browser handles it as usual.
 */
export function useGuardedLink(): (to: string) => (event: MouseEvent) => void {
  const confirmLeave = useConfirmLeave();
  const navigate = useNavigate();
  return useCallback(
    (to: string) => (event: MouseEvent) => {
      if (opensElsewhere(event)) return;
      event.preventDefault();
      void confirmLeave().then((leave) => {
        if (leave) navigate(to);
      });
    },
    [confirmLeave, navigate],
  );
}
