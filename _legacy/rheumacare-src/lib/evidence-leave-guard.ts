const guards = new Set<() => boolean>();

export function registerEvidenceLeaveGuard(guard: () => boolean) {
  guards.add(guard);
  return () => { guards.delete(guard); };
}

/** Used before parent controls unmount an evidence workspace. */
export function confirmEvidenceLeave() {
  return [...guards].every(guard => guard());
}

