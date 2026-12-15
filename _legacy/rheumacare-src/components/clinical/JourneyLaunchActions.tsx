import { Link } from 'wouter';
import { Route } from 'lucide-react';
import { useStaffAccess } from '@/lib/staff-access';

export type JourneyDepartment = 'rheumatology' | 'oncology' | 'nephrology';

const journeyPaths: Record<JourneyDepartment, string> = {
  rheumatology: '/journey',
  oncology: '/oncology/journey',
  nephrology: '/nephrology/journey',
};

function journeyHref(department: JourneyDepartment, patientId?: number) {
  const path = journeyPaths[department];
  return patientId ? `${path}?patientId=${patientId}` : path;
}

export function JourneyLaunchActions({
  patientId,
  compact = false,
}: {
  patientId?: number;
  compact?: boolean;
}) {
  const { canAccessDepartment } = useStaffAccess();
  return (
    <div className={`flex flex-wrap gap-2 ${compact ? 'gap-1.5' : ''}`}>
      {([
        ['rheumatology', 'Rheumatology'],
        ['oncology', 'Oncology'],
        ['nephrology', 'Nephrology'],
      ] as const).filter(([department]) => canAccessDepartment(department)).map(([department, label]) => (
        <Link
          key={department}
          href={journeyHref(department, patientId)}
          className={`inline-flex items-center justify-center rounded-md border border-input bg-background font-medium transition-colors hover:bg-accent hover:text-accent-foreground ${
            compact ? 'h-8 px-2 text-[11px]' : 'h-9 px-3 text-xs'
          }`}
          data-testid={`start-${department}-journey${patientId ? `-${patientId}` : ''}`}
        >
          <Route className={compact ? 'mr-1.5 h-3 w-3' : 'mr-1.5 h-3.5 w-3.5'} />
          {label}
        </Link>
      ))}
    </div>
  );
}