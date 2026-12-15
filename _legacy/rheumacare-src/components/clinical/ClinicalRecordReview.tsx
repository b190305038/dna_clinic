import { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';

export type ClinicalReviewStatus = 'pending' | 'approved' | 'rejected' | string;

export type ClinicalReviewRecord = {
  id?: string | number | null;
  reviewStatus?: ClinicalReviewStatus | null;
  reviewerName?: string | null;
  reviewedByName?: string | null;
  reviewer?: string | null;
  reviewerId?: string | number | null;
  reviewedBy?: string | number | null;
  reviewedAt?: string | Date | null;
  disposition?: string | null;
  reviewNote?: string | null;
  rationale?: string | null;
};

type ClinicalRecordReviewProps = {
  record?: ClinicalReviewRecord;
  metadata?: ClinicalReviewRecord;
  resource?: 'diagnoses' | 'test-orders' | 'test-results' | 'referrals';
  recordId?: string | number | null;
  onReview?: (status: 'approved' | 'rejected', rationale: string) => void | Promise<void>;
  onReviewed?: (record: ClinicalReviewRecord) => void | Promise<void>;
  isSubmitting?: boolean;
  disabled?: boolean;
  className?: string;
};

function formatStatus(status?: string | null) {
  const normalized = status === 'reviewed' ? 'approved' : (status || 'pending').toLowerCase();
  if (normalized === 'approved') return 'Clinician approved';
  if (normalized === 'rejected') return 'Rejected';
  return 'Pending draft';
}

function formatTime(value?: string | Date | null) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

export function ClinicalRecordReview({
  record,
  metadata,
  resource,
  recordId,
  onReview,
  onReviewed,
  isSubmitting = false,
  disabled = false,
  className,
}: ClinicalRecordReviewProps) {
  const reviewRecord = record || metadata || {};
  const { toast } = useToast();
  const [decision, setDecision] = useState<'approved' | 'rejected' | null>(null);
  const [rationale, setRationale] = useState('');
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const status = reviewRecord.reviewStatus === 'reviewed' ? 'approved' : (reviewRecord.reviewStatus || 'pending').toLowerCase();
  const reviewerId = reviewRecord.reviewedBy || reviewRecord.reviewerId;
  const reviewerName = reviewRecord.reviewerName || reviewRecord.reviewedByName || reviewRecord.reviewer;
  const reviewer = reviewerName
    ? `${reviewerName}${reviewerId ? ` (#${reviewerId})` : ''}`
    : (reviewerId ? `Staff #${reviewerId}` : null);
  const reviewedAt = formatTime(reviewRecord.reviewedAt);
  const note = reviewRecord.reviewNote || reviewRecord.rationale;
  const rationaleLength = rationale.trim().length;
  const valid = rationaleLength >= 3 && rationaleLength <= 2000;
  const busy = isSubmitting || localSubmitting;
  const hasRecordId = recordId !== undefined && recordId !== null
    || reviewRecord.id !== undefined && reviewRecord.id !== null;

  const close = () => {
    if (busy) return;
    setDecision(null);
    setRationale('');
  };

  const submit = async (reviewStatus: 'approved' | 'rejected') => {
    if (!valid || busy) return;
    setLocalSubmitting(true);
    try {
      if (onReview) {
        await onReview(reviewStatus, rationale.trim());
      } else if (resource && recordId !== undefined && recordId !== null) {
        const response = await fetch(`/api/${resource}/${recordId}/review`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reviewStatus,
            disposition: reviewStatus === 'approved' ? 'accepted' : 'rejected',
            reviewNote: rationale.trim(),
          }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || `Review failed (${response.status})`);
        await onReviewed?.(body);
        toast({ title: reviewStatus === 'approved' ? 'Record approved' : 'Record rejected', description: 'The clinical review was saved.' });
      } else {
        return;
      }
      setDecision(null);
      setRationale('');
    } catch (error) {
      if (!onReview) {
        toast({
          title: 'Could not save review',
          description: error instanceof Error ? error.message : 'Review failed',
          variant: 'destructive',
        });
      }
      // Keep the dialog open so the rationale is not lost.
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <div className={cn('min-w-[220px] space-y-1.5', className)}>
      <Badge
        variant="outline"
        className={cn(
          status === 'approved' && 'border-emerald-200 bg-emerald-50 text-emerald-800',
          status === 'rejected' && 'border-red-200 bg-red-50 text-red-800',
          status !== 'approved' && status !== 'rejected' && 'border-amber-200 bg-amber-50 text-amber-800',
        )}
      >
        {formatStatus(status)}
      </Badge>
      {(reviewer || reviewedAt || reviewRecord.disposition || note) && (
        <div className="space-y-0.5 text-[11px] leading-4 text-muted-foreground">
          {(reviewer || reviewedAt) && <p>{reviewer || 'Reviewer not recorded'}{reviewedAt ? ` · ${reviewedAt}` : ''}</p>}
          {reviewRecord.disposition && <p>Disposition: {reviewRecord.disposition}</p>}
          {note && <p className="max-w-xs whitespace-normal break-words">Rationale: {note}</p>}
        </div>
      )}
      {hasRecordId && (onReview || resource) && <div className="flex gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          disabled={disabled || busy}
          onClick={() => setDecision('approved')}
        >
          <ShieldCheck className="mr-1 h-3 w-3" />Review
        </Button>
      </div>}

      <Dialog open={decision !== null} onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review clinical record</DialogTitle>
            <DialogDescription>
              This decision and your rationale will be persisted with your reviewer identity and timestamp.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="clinical-review-rationale">Clinical rationale</Label>
            <Textarea
              id="clinical-review-rationale"
              value={rationale}
              onChange={(event) => setRationale(event.target.value)}
              placeholder="Enter the reason for this review decision"
              maxLength={2000}
              className="min-h-28"
            />
            <div className="flex justify-between text-xs">
              <span className={rationaleLength > 0 && rationaleLength < 3 ? 'text-destructive' : 'text-muted-foreground'}>
                Required, 3–2000 characters
              </span>
              <span className="text-muted-foreground">{rationaleLength}/2000</span>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button>
            <Button
              type="button"
              disabled={!valid || busy}
              onClick={() => submit('rejected')}
              className="bg-red-700 hover:bg-red-800"
            >
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Reject
            </Button>
            <Button
              type="button"
              disabled={!valid || busy}
              onClick={() => submit('approved')}
              className="bg-emerald-700 hover:bg-emerald-800"
            >
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Approve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}