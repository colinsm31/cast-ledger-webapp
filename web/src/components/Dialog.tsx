import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ScanConstants } from '../lib/scanBuffer';

type Tone = 'default' | 'danger';

interface DialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: Tone;
}

interface ChoiceOptions extends DialogOptions {
  /** The second choice's button, between Cancel and the main one. */
  secondaryLabel: string;
}

/** What closed a dialog: its main button, its second choice, Cancel, or Escape / a click outside / a newer dialog. */
type DialogResult = 'confirm' | 'secondary' | 'cancel' | 'dismiss';

interface DialogState extends DialogOptions {
  /** Changes with each dialog, so a replacement remounts and takes focus. */
  id: number;
  mode: 'confirm' | 'alert' | 'choose';
  secondaryLabel?: string;
  resolve: (result: DialogResult) => void;
}

interface DialogApi {
  // Yes/No — resolves true if confirmed.
  confirm: (options: DialogOptions) => Promise<boolean>;
  // Single-button warning/notice — resolves when dismissed.
  alert: (options: DialogOptions) => Promise<void>;
  // Two choices and Cancel — resolves 'confirm' or 'secondary', or null for
  // Cancel, Escape, a click outside or a newer dialog (4C review: a dismissal
  // mustn't count as a choice).
  choose: (options: ChoiceOptions) => Promise<'confirm' | 'secondary' | null>;
}

const DialogContext = createContext<DialogApi | null>(null);

export function useDialog(): DialogApi {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('useDialog must be used within a DialogProvider');
  return ctx;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DialogState | null>(null);
  // The open dialog, readable synchronously so a second dialog can answer the
  // first one, and the element that had focus before, to return it on close.
  const openRef = useRef<DialogState | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const nextIdRef = useRef(0);
  // When the last character key landed in the dialog, to spot a scanner's Enter.
  const lastCharKeyAtRef = useRef(Number.NEGATIVE_INFINITY);

  const show = useCallback((options: Omit<DialogState, 'id'>) => {
    const next = { ...options, id: ++nextIdRef.current };
    if (openRef.current) {
      // Only one dialog at a time: the one already showing is cancelled so
      // whoever is waiting on it doesn't hang (#39).
      openRef.current.resolve('dismiss');
    } else {
      returnFocusRef.current = document.activeElement as HTMLElement | null;
    }
    openRef.current = next;
    setState(next);
  }, []);

  const confirm = useCallback(
    (options: DialogOptions) =>
      new Promise<boolean>((resolve) =>
        show({ ...options, mode: 'confirm', resolve: (result) => resolve(result === 'confirm') }),
      ),
    [show],
  );
  const choose = useCallback(
    (options: ChoiceOptions) =>
      new Promise<'confirm' | 'secondary' | null>((resolve) =>
        show({
          ...options,
          mode: 'choose',
          resolve: (result) => resolve(result === 'confirm' || result === 'secondary' ? result : null),
        }),
      ),
    [show],
  );
  const alert = useCallback(
    (options: DialogOptions) =>
      new Promise<void>((resolve) => show({ ...options, mode: 'alert', resolve: () => resolve() })),
    [show],
  );

  const close = useCallback((result: DialogResult) => {
    const current = openRef.current;
    if (!current) return;
    openRef.current = null;
    setState(null);
    current.resolve(result);
  }, []);

  // The page behind doesn't scroll while a dialog is open (#11).
  useEffect(() => {
    if (!state) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [state]);

  // Give focus back to where it was once the dialog is gone, unless the code
  // that opened it has already moved focus somewhere else.
  useEffect(() => {
    if (state) return;
    const active = document.activeElement;
    if (!active || active === document.body) returnFocusRef.current?.focus();
    returnFocusRef.current = null;
  }, [state]);

  // Escape cancels; Tab and Shift+Tab stay on the dialog's buttons (#39); a
  // scanner's Enter doesn't press a button.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close('dismiss');
      return;
    }
    if (e.key.length === 1) {
      lastCharKeyAtRef.current = e.timeStamp;
      return;
    }
    if (e.key === 'Enter') {
      // A scanner types its code then Enter within milliseconds. That Enter
      // would press the focused button (e.g. "Add to card"), so ignore it; a
      // person's Enter still works.
      if (e.timeStamp - lastCharKeyAtRef.current <= ScanConstants.maxGapMs) e.preventDefault();
      return;
    }
    if (e.key !== 'Tab') return;
    const buttons = Array.from(panelRef.current?.querySelectorAll('button') ?? []);
    if (buttons.length === 0) return;
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.shiftKey ? -1 : 1;
    // From the dialog itself (after a click on its text), Tab goes to the
    // first button and Shift+Tab to the last.
    const next =
      index === -1
        ? buttons[e.shiftKey ? buttons.length - 1 : 0]
        : buttons[(index + step + buttons.length) % buttons.length];
    e.preventDefault();
    next.focus();
  }

  // On a danger dialog Cancel has focus, so a stray Enter (or a scanner's
  // Enter) doesn't delete anything (#39).
  const focusCancel = state?.mode !== 'alert' && state?.tone === 'danger';

  return (
    <DialogContext.Provider value={{ confirm, alert, choose }}>
      {children}
      {state && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => close('dismiss')}
        >
          <div
            key={state.id}
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={state.title ?? state.message}
            // Focusable, so a click on the dialog's text keeps focus inside it
            // and Escape and Tab still work (#11).
            tabIndex={-1}
            onKeyDown={onKeyDown}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            {state.title && <h2 className="text-lg font-bold text-slate-900">{state.title}</h2>}
            <p className="mt-1 text-sm text-slate-600">{state.message}</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {state.mode !== 'alert' && (
                <button
                  autoFocus={focusCancel}
                  onClick={() => close('cancel')}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {state.cancelLabel ?? 'Cancel'}
                </button>
              )}
              {state.mode === 'choose' && (
                <button
                  onClick={() => close('secondary')}
                  className="rounded-lg border border-blue-300 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50"
                >
                  {state.secondaryLabel}
                </button>
              )}
              <button
                autoFocus={!focusCancel}
                onClick={() => close('confirm')}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${
                  state.tone === 'danger' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {state.confirmLabel ?? (state.mode === 'alert' ? 'OK' : 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}
