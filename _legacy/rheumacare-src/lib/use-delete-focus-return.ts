import { useCallback, useEffect, useRef } from 'react';

type PendingPostDeleteFocus = {
  deletedId: number;
  preferredIds: number[];
  dialogClosed: boolean;
  provisionalTarget: HTMLElement | null;
};

/**
 * Manages keyboard focus when a delete confirmation dialog closes:
 * - On cancel/dismissal without deletion: restores focus to the initiating delete button.
 * - On successful deletion: moves focus to the next remaining record's delete button,
 *   the preceding record's delete button when deleting the last item in a multi-record list,
 *   or the list heading when no records remain.
 *   Also reconciles focus once the list refresh removes the deleted record.
 */
export function useDeleteFocusReturn(visibleIds: readonly number[]) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const fallbackRef = useRef<HTMLHeadingElement | null>(null);
  const buttonRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const visibleIdsRef = useRef<readonly number[]>(visibleIds);
  visibleIdsRef.current = visibleIds;
  const pendingPostDeleteRef = useRef<PendingPostDeleteFocus | null>(null);

  const registerDeleteButton = useCallback((id: number) => (element: HTMLButtonElement | null) => {
    if (element) {
      buttonRefs.current.set(id, element);
    } else {
      buttonRefs.current.delete(id);
    }
  }, []);

  const captureDeleteTrigger = useCallback((element: HTMLButtonElement | null) => {
    triggerRef.current = element;
    pendingPostDeleteRef.current = null;
  }, []);

  const planPostDeleteFocus = useCallback((deletedId: number) => {
    const ids = visibleIdsRef.current;
    const index = ids.indexOf(deletedId);
    const preferredIds = index >= 0
      ? [...ids.slice(index + 1), ...ids.slice(0, index).reverse()]
      : ids.filter((id) => id !== deletedId);
    pendingPostDeleteRef.current = {
      deletedId,
      preferredIds,
      dialogClosed: false,
      provisionalTarget: null,
    };
  }, []);

  const resolvePostDeleteTarget = useCallback((pending: PendingPostDeleteFocus): HTMLElement | null => {
    const currentIds = new Set(visibleIdsRef.current);
    for (const id of pending.preferredIds) {
      if (id === pending.deletedId || !currentIds.has(id)) continue;
      const button = buttonRefs.current.get(id);
      if (button?.isConnected) return button;
    }
    for (const id of visibleIdsRef.current) {
      if (id === pending.deletedId) continue;
      const button = buttonRefs.current.get(id);
      if (button?.isConnected) return button;
    }
    return fallbackRef.current?.isConnected ? fallbackRef.current : null;
  }, []);

  const handleCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault();
    const pending = pendingPostDeleteRef.current;
    if (pending) {
      pending.dialogClosed = true;
      const target = resolvePostDeleteTarget(pending);
      if (target) {
        target.focus();
      }
      if (!visibleIdsRef.current.includes(pending.deletedId)) {
        pendingPostDeleteRef.current = null;
        triggerRef.current = null;
      } else {
        pending.provisionalTarget = target;
      }
      return;
    }

    if (triggerRef.current?.isConnected) {
      triggerRef.current.focus();
    }
    triggerRef.current = null;
  }, [resolvePostDeleteTarget]);

  useEffect(() => {
    const pending = pendingPostDeleteRef.current;
    if (!pending || !pending.dialogClosed) return;
    if (visibleIds.includes(pending.deletedId)) return;

    const active = document.activeElement;
    const shouldMoveFocus =
      active === null
      || active === document.body
      || active === triggerRef.current
      || active === pending.provisionalTarget
      || !active.isConnected;

    if (shouldMoveFocus) {
      const target = resolvePostDeleteTarget(pending);
      if (target && document.activeElement !== target) {
        target.focus();
      }
    }

    pendingPostDeleteRef.current = null;
    triggerRef.current = null;
  }, [visibleIds, resolvePostDeleteTarget]);

  return {
    fallbackRef,
    registerDeleteButton,
    captureDeleteTrigger,
    planPostDeleteFocus,
    handleCloseAutoFocus,
  };
}
