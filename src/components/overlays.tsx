import { AlertTriangle } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { Button, Field, Modal, Textarea } from './ui';

// ---------------- confirm / prompt ----------------
interface ConfirmReq {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  input?: { label: string; placeholder?: string; required?: boolean; minLength?: number; defaultValue?: string };
  resolve: (v: string | boolean | null) => void;
}

let current: ConfirmReq | null = null;
const subs = new Set<() => void>();
const setCurrent = (r: ConfirmReq | null) => {
  current = r;
  subs.forEach((s) => s());
};

/** Ask for confirmation. Resolves true / false. */
export function confirmDialog(opts: Omit<ConfirmReq, 'resolve' | 'input'>): Promise<boolean> {
  return new Promise((resolve) => setCurrent({ ...opts, resolve: (v) => resolve(!!v) }));
}

/** Ask for a reason or short text. Resolves the text, or null if cancelled. */
export function promptDialog(opts: Omit<ConfirmReq, 'resolve'> & { input: NonNullable<ConfirmReq['input']> }): Promise<string | null> {
  return new Promise((resolve) => setCurrent({ ...opts, resolve: (v) => resolve(typeof v === 'string' ? v : null) }));
}

export function DialogHost() {
  const req = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => current,
  );
  const [text, setText] = useState('');
  useEffect(() => setText(req?.input?.defaultValue ?? ''), [req]);
  if (!req) return null;
  const close = (v: string | boolean | null) => {
    req.resolve(v);
    setCurrent(null);
  };
  const min = req.input?.minLength ?? (req.input?.required ? 3 : 0);
  const invalid = !!req.input && text.trim().length < min;
  return (
    <Modal
      open
      size="sm"
      onClose={() => close(req.input ? null : false)}
      title={
        <span className="flex items-center gap-2">
          {req.danger && <AlertTriangle className="size-4 text-danger" />}
          {req.title}
        </span>
      }
      footer={
        <>
          <Button onClick={() => close(req.input ? null : false)}>Cancel</Button>
          <Button variant={req.danger ? 'danger' : 'primary'} disabled={invalid} onClick={() => close(req.input ? text.trim() : true)}>
            {req.confirmLabel ?? 'Confirm'}
          </Button>
        </>
      }
    >
      {req.message && <div className="text-sm text-muted">{req.message}</div>}
      {req.input && (
        <Field label={req.input.label} required={req.input.required} className="mt-3" hint={min ? `At least ${min} characters` : undefined}>
          <Textarea
            autoFocus
            placeholder={req.input.placeholder}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !invalid) close(text.trim());
            }}
          />
        </Field>
      )}
    </Modal>
  );
}

// ---------------- print ----------------
let printContent: ReactNode = null;
const printSubs = new Set<() => void>();

/**
 * Print a React node. The same document components used on screen render into
 * #print-root, then the browser print dialog opens (choose "Save as PDF" for a PDF).
 */
export function printNode(node: ReactNode, title?: string) {
  printContent = node;
  printSubs.forEach((s) => s());
  const prevTitle = document.title;
  if (title) document.title = title;
  // wait for render + fonts
  requestAnimationFrame(() =>
    setTimeout(async () => {
      try {
        await document.fonts?.ready;
      } catch {
        /* ignore */
      }
      window.print();
      document.title = prevTitle;
    }, 60),
  );
}

export function PrintHost() {
  const node = useSyncExternalStore(
    (cb) => {
      printSubs.add(cb);
      return () => printSubs.delete(cb);
    },
    () => printContent,
  );
  let root = document.getElementById('print-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'print-root';
    document.body.appendChild(root);
  }
  return createPortal(node, root);
}
