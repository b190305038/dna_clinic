import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetInstitutionalAuthorityQueryKey,
  getInstitutionalAuthority,
  useGetInstitutionalAuthority,
  useSaveInstitutionalAuthority,
  useValidateInstitutionalAuthority,
} from "@workspace/api-client-react";
import { AuthorityIntakePanel, type IntakePanelProps } from "./AuthorityIntakePanel";

// Admin-only (mounted inside GovernanceReadinessView). Evidence preparation, never verification.
export function AuthorityIntakeView() {
  const qc = useQueryClient();
  const query = useGetInstitutionalAuthority({ query: { queryKey: getGetInstitutionalAuthorityQueryKey(), staleTime: 15_000 } });
  const refresh = () => void qc.invalidateQueries({ queryKey: getGetInstitutionalAuthorityQueryKey() });
  const save = useSaveInstitutionalAuthority({ mutation: { onSuccess: refresh, retry: false } });
  const validate = useValidateInstitutionalAuthority({ mutation: { onSuccess: refresh } });
  const [validation, setValidation] = useState<IntakePanelProps["validation"]>(null);

  return <section className="space-y-3" aria-labelledby="authority-intake-heading">
    <header>
      <h2 id="authority-intake-heading" className="text-2xl font-semibold tracking-tight text-slate-900">Institutional Authority Evidence Intake</h2>
      <p className="mt-1 text-sm text-slate-600">Record references to charter, appointment method and appointment evidence. This does not verify, appoint or open anything.</p>
    </header>
    <AuthorityIntakePanel
      data={query.data} isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}
      onSave={(data, cb) => save.mutate({ data }, {
        onSuccess: cb.onSuccess,
        onError: (error) => { if (error.status === 409) cb.onConflict(); },
      })} saving={save.isPending} saveError={save.error}
      onLoadLatest={async () => {
        // Fetch independently: a failed comparison must not replace the editor
        // with the list query's error screen or lose the captured local values.
        const latest = await getInstitutionalAuthority();
        qc.setQueryData(getGetInstitutionalAuthorityQueryKey(), latest);
        return latest;
      }}
      onValidate={(id) => validate.mutate({ id }, { onSuccess: (r) => setValidation(r) })}
      validating={validate.isPending} validateError={validate.error} validation={validation}
    />
  </section>;
}
