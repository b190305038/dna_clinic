type ListRecoveryStatusProps = {
  id: string;
  list: string;
  errorUpdatedAt: number;
  failed: boolean;
  fetching: boolean;
};

// Keep the live region mounted before its text changes. A disappearing alert
// alone does not announce successful recovery. Do not put list records here.
export function ListRecoveryStatus({ id, list, errorUpdatedAt, failed, fetching }: ListRecoveryStatusProps) {
  const message = errorUpdatedAt === 0 ? ''
    : fetching ? `Retrying ${list}…`
    : failed ? ''
    : `${list[0].toUpperCase()}${list.slice(1)} loaded successfully.`;
  return <p id={id} role="status" aria-live="polite" aria-atomic="true" className="sr-only">{message}</p>;
}
