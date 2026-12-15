import { Loader2, Search, X } from 'lucide-react';
import {
  cloneElement,
  createContext,
  forwardRef,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';

import type { Tone } from '@/lib/clinical';
import { cn, initials } from '@/lib/utils';

// ---------------- Button ----------------
type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'soft';
type Size = 'xs' | 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 shadow-sm shadow-brand-900/10',
  secondary: 'bg-ink text-white hover:bg-ink/90',
  outline: 'border border-line bg-white text-ink hover:bg-slate-50 hover:border-slate-300',
  ghost: 'text-muted hover:bg-slate-100 hover:text-ink',
  danger: 'bg-danger text-white hover:bg-red-800',
  soft: 'bg-brand-50 text-brand-800 hover:bg-brand-100',
};
const SIZES: Record<Size, string> = {
  xs: 'h-7 px-2 text-xs gap-1 rounded-md',
  sm: 'h-8 px-3 text-label gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-sm gap-2 rounded-lg',
  lg: 'h-11 px-5 text-title gap-2 rounded-xl',
  icon: 'h-9 w-9 rounded-lg justify-center',
  'icon-sm': 'h-7 w-7 rounded-md justify-center',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'outline', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex shrink-0 items-center font-medium whitespace-nowrap transition select-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="animate-spin" /> : icon}
      {children}
    </button>
  );
});

// ---------------- Form fields ----------------
export function Field({ label, hint, error, required, children, className }: { label?: ReactNode; hint?: ReactNode; error?: string; required?: boolean; children: ReactNode; className?: string }) {
  const id = useId();
  const child = isValidElement(children) ? cloneElement(children as ReactElement<{ id?: string; 'aria-invalid'?: boolean }>, { id, 'aria-invalid': !!error || undefined }) : children;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-label font-medium text-ink">
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
        </label>
      )}
      {child}
      {error ? <p className="text-xs text-danger">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn('field', className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn('field min-h-[80px] leading-relaxed', className)} {...p} />;
});

export function Select({ className, options, placeholder, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { options: (string | { value: string; label: string })[]; placeholder?: string }) {
  return (
    <select className={cn('field', className)} {...p}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => {
        const v = typeof o === 'string' ? { value: o, label: o } : o;
        return (
          <option key={v.value} value={v.value}>
            {v.label}
          </option>
        );
      })}
    </select>
  );
}

/** Compact pill dropdown for filter bars. Shows the placeholder ("All doctors") when empty;
 *  when a value is chosen it is tinted and gets a clear (×) button. onChange receives a normal change event. */
export function FilterSelect({ className, options, placeholder, icon, value, onChange, ...p }: Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value'> & { value: string; options: (string | { value: string; label: string })[]; placeholder?: string; icon?: ReactNode }) {
  const on = value !== '';
  const clear = () => onChange?.({ target: { value: '' }, currentTarget: { value: '' } } as unknown as React.ChangeEvent<HTMLSelectElement>);
  return (
    <div className={cn('relative inline-flex max-w-full shrink-0 items-center', className)}>
      {icon && <span className={cn('pointer-events-none absolute left-3 [&_svg]:size-3.5', on ? 'text-brand-700' : 'text-slate-400')}>{icon}</span>}
      <select aria-label={p['aria-label'] ?? placeholder} title={p.title ?? (on ? undefined : placeholder)} value={value} onChange={onChange} className={cn('filter-select', icon && 'pl-8', on && 'is-on')} {...p}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => {
          const v = typeof o === 'string' ? { value: o, label: o[0].toUpperCase() + o.slice(1) } : o;
          return <option key={v.value} value={v.value}>{v.label}</option>;
        })}
      </select>
      {on && (
        <button type="button" aria-label={`Clear ${p['aria-label'] ?? placeholder ?? 'filter'}`} onClick={clear} className="absolute right-1.5 grid size-6 place-items-center rounded-full text-brand-700 hover:bg-brand-200/60">
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; description?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5 text-sm', disabled && 'cursor-not-allowed opacity-60')}>
      <input type="checkbox" className="mt-0.5 size-4 rounded border-line accent-brand-700" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {(label || description) && (
        <span>
          <span className="text-ink">{label}</span>
          {description && <span className="block text-xs text-muted">{description}</span>}
        </span>
      )}
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled, size = 'md' }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; size?: 'sm' | 'md' }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2.5 text-sm', disabled && 'cursor-not-allowed opacity-50')}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn('relative shrink-0 rounded-full transition', size === 'sm' ? 'h-4.5 w-8' : 'h-5.5 w-10', checked ? 'bg-brand-600' : 'bg-slate-300')}
      >
        <span className={cn('absolute top-0.5 left-0.5 rounded-full bg-white shadow transition', size === 'sm' ? 'size-3.5' : 'size-4.5', checked && (size === 'sm' ? 'translate-x-3.5' : 'translate-x-4.5'))} />
      </button>
      {label}
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
      <input autoFocus={autoFocus} className="field pl-9" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" aria-label="Clear search" className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted hover:bg-slate-100" onClick={() => onChange('')}>
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

// ---------------- Display ----------------
export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-2xl border border-line bg-white shadow-card', className)} {...p}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, actions, icon, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 border-b border-line/70 px-5 py-4', className)}>
      <div className="flex min-w-0 items-center gap-3">
        {icon && <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 [&_svg]:size-4.5">{icon}</div>}
        <div className="min-w-0">
          <h3 className="truncate text-title font-semibold text-ink">{title}</h3>
          {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  teal: 'bg-brand-50 text-brand-800 ring-brand-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-red-800 ring-red-200',
  blue: 'bg-sky-50 text-sky-800 ring-sky-200',
  violet: 'bg-violet-50 text-violet-800 ring-violet-200',
  indigo: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
};
const DOTS: Record<Tone, string> = {
  slate: 'bg-slate-400', teal: 'bg-brand-500', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500', blue: 'bg-sky-500', violet: 'bg-violet-500', indigo: 'bg-indigo-500',
};

export function Badge({ tone = 'slate', children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-caption font-medium whitespace-nowrap ring-1 ring-inset', TONES[tone], className)}>
      {dot && <span className={cn('size-1.5 rounded-full', DOTS[tone])} />}
      {children}
    </span>
  );
}

export function Avatar({ name, size = 'md', className, tone }: { name: string; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string; tone?: number }) {
  const palette = ['bg-brand-100 text-brand-800', 'bg-sky-100 text-sky-800', 'bg-amber-100 text-amber-800', 'bg-violet-100 text-violet-800', 'bg-rose-100 text-rose-800', 'bg-emerald-100 text-emerald-800'];
  const idx = tone ?? [...name].reduce((s, c) => s + c.charCodeAt(0), 0) % palette.length;
  const sz = { sm: 'size-7 text-caption', md: 'size-9 text-xs', lg: 'size-12 text-sm', xl: 'size-16 text-lg' }[size];
  return <div className={cn('grid shrink-0 place-items-center rounded-full font-semibold', palette[idx], sz, className)}>{initials(name) || '?'}</div>;
}

// ---------------- Page shell ----------------
/** True inside a page that is shown within another page (Clinic setup, Billing tabs, Review inbox). */
const EmbedContext = createContext(false);
export const useEmbedded = () => useContext(EmbedContext);
/** Wrap a page rendered inside another page: its PageHeader becomes a compact section header (no second page title or breadcrumb). */
export function Embedded({ children }: { children: ReactNode }) {
  return <EmbedContext.Provider value={true}>{children}</EmbedContext.Provider>;
}

export function PageHeader({ title, subtitle, actions, breadcrumb }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; breadcrumb?: ReactNode }) {
  const embedded = useEmbedded();
  if (embedded)
    return (
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-title font-semibold text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    );
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {breadcrumb && <div className="mb-1.5 text-xs text-muted">{breadcrumb}</div>}
        <h1 className="text-display leading-tight font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Standard page frame: header (title, breadcrumb, actions) + content. Inside <Embedded> the header turns compact. */
export function PageShell({ title, subtitle, actions, breadcrumb, children, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; breadcrumb?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <PageHeader title={title} subtitle={subtitle} actions={actions} breadcrumb={breadcrumb} />
      {children}
    </div>
  );
}

export function Stat({ label, value, icon, hint, tone = 'teal', onClick }: { label: string; value: ReactNode; icon?: ReactNode; hint?: ReactNode; tone?: Tone; onClick?: () => void }) {
  const bg: Record<Tone, string> = { teal: 'bg-brand-50 text-brand-700', green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-700', red: 'bg-red-50 text-red-700', blue: 'bg-sky-50 text-sky-700', violet: 'bg-violet-50 text-violet-700', indigo: 'bg-indigo-50 text-indigo-700', slate: 'bg-slate-100 text-slate-700' };
  return (
    <Card className={cn('p-4', onClick && 'cursor-pointer transition hover:border-brand-300 hover:shadow-pop')} onClick={onClick}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted">{label}</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-ink">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
        </div>
        {icon && <div className={cn('grid size-10 place-items-center rounded-xl [&_svg]:size-5', bg[tone])}>{icon}</div>}
      </div>
    </Card>
  );
}

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {icon && <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-slate-100 text-muted [&_svg]:size-6">{icon}</div>}
      <p className="font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-slate-50 px-1.5 py-0.5 font-mono text-2xs text-muted">{children}</kbd>;
}

export function Tabs<T extends string>({ tabs, value, onChange, className, size = 'md' }: { tabs: { value: T; label: ReactNode; count?: number; icon?: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div role="tablist" className={cn('flex gap-1 overflow-x-auto rounded-xl bg-slate-100/80 p-1 scroll-thin', className)}>
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          type="button"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition [&_svg]:size-4',
            size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-label',
            value === t.value ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink',
          )}
        >
          {t.icon}
          {t.label}
          {t.count !== undefined && <span className={cn('rounded-full px-1.5 text-2xs', value === t.value ? 'bg-brand-100 text-brand-800' : 'bg-slate-200 text-slate-600')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------- Overlays ----------------
function useEsc(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  className?: string;
}) {
  useEsc(open, onClose);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) {
      const prev = document.activeElement as HTMLElement | null;
      setTimeout(() => {
        const el = ref.current?.querySelector<HTMLElement>('[autofocus], input:not([type=hidden]), textarea, select, button');
        el?.focus();
      }, 20);
      return () => prev?.focus?.();
    }
  }, [open]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl', full: 'max-w-[min(1200px,96vw)]' }[size];
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-3 backdrop-blur-[2px] animate-in sm:p-6 sm:pt-[8vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" className={cn('flex max-h-[88vh] w-full flex-col rounded-2xl bg-white shadow-pop animate-pop', w, className)}>
        {title && (
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-ink">{title}</h2>
              {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
            </div>
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
              <X />
            </Button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 scroll-thin">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-slate-50/60 px-5 py-3 rounded-b-2xl">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, description, children, footer, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEsc(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30 animate-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={cn('flex h-full w-full flex-col bg-white shadow-pop animate-slide', width)}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
            <X />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 scroll-thin">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Lightweight dropdown menu. */
export function Menu({ trigger, items, align = 'right', width = 'w-56' }: { trigger: ReactElement; items: ({ label: ReactNode; icon?: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean; hint?: string } | 'sep' | null | false)[]; align?: 'left' | 'right'; width?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative inline-block">
      {cloneElement(trigger as ReactElement<{ onClick?: (e: React.MouseEvent) => void; 'aria-expanded'?: boolean }>, {
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation();
          setOpen((o) => !o);
        },
        'aria-expanded': open,
      })}
      {open && (
        <div className={cn('absolute z-40 mt-1.5 rounded-xl border border-line bg-white p-1 shadow-pop animate-pop', width, align === 'right' ? 'right-0' : 'left-0')}>
          {items.filter(Boolean).map((it, i) =>
            it === 'sep' ? (
              <div key={i} className="my-1 h-px bg-line" />
            ) : it ? (
              <button
                key={i}
                type="button"
                disabled={it.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  it.onClick();
                }}
                className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-label transition disabled:opacity-40 [&_svg]:size-4', it.danger ? 'text-danger hover:bg-red-50' : 'text-ink hover:bg-slate-100')}
              >
                {it.icon && <span className={it.danger ? '' : 'text-muted'}>{it.icon}</span>}
                <span className="flex-1">{it.label}</span>
                {it.hint && <span className="text-caption text-muted">{it.hint}</span>}
              </button>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto scroll-thin', className)}>
      <table className="w-full text-left text-sm [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-caption [&_th]:font-semibold [&_th]:tracking-wide [&_th]:text-muted [&_th]:uppercase [&_thead]:border-b [&_thead]:border-line [&_thead]:bg-slate-50/70 [&_tbody_tr]:border-b [&_tbody_tr]:border-line/60 [&_tbody_tr:last-child]:border-0 [&_tbody_tr:hover]:bg-slate-50/60">
        {children}
      </table>
    </div>
  );
}

export function InfoRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <span className="shrink-0 text-muted">{label}</span>
      <span className="text-right font-medium text-ink">{value || '—'}</span>
    </div>
  );
}

export function Alert({ tone = 'amber', icon, title, children, className }: { tone?: Tone; icon?: ReactNode; title?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex gap-3 rounded-xl px-4 py-3 text-sm ring-1 ring-inset [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0', TONES[tone], className)}>
      {icon}
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5', 'opacity-90')}>{children}</div>}
      </div>
    </div>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-slate-100', className)}>
      <div className="h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-400 transition-all" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function TagInput({ value, onChange, placeholder, suggestions = [] }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; suggestions?: string[] }) {
  const [text, setText] = useState('');
  const add = (t: string) => {
    const v = t.trim();
    if (v && !value.includes(v)) onChange([...value, v]);
    setText('');
  };
  const listId = useId();
  return (
    <div className="field flex min-h-[38px] flex-wrap items-center gap-1.5 py-1.5">
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800">
          {t}
          <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((x) => x !== t))} className="text-brand-600 hover:text-danger">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        list={listId}
        className="min-w-[120px] flex-1 bg-transparent text-sm outline-none"
        placeholder={value.length ? '' : placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add(text);
          } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => text && add(text)}
      />
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

// ---------------- Pagination, skeletons, tooltips, error states ----------------
export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return <div className="px-4 py-3 text-xs text-muted">{total} {total === 1 ? 'record' : 'records'}</div>;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-muted" aria-label="Pagination">
      <span>
        Showing <b className="text-ink">{from}–{to}</b> of <b className="text-ink">{total}</b>
      </span>
      <div className="flex items-center gap-1">
        <Button size="xs" variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        {Array.from({ length: pages }, (_, i) => i + 1)
          .filter((p) => p === 1 || p === pages || Math.abs(p - page) <= 1)
          .map((p, i, arr) => (
            <span key={p} className="flex items-center">
              {i > 0 && p - arr[i - 1] > 1 && <span className="px-1">…</span>}
              <button type="button" aria-current={p === page ? 'page' : undefined} onClick={() => onPage(p)} className={cn('min-w-7 rounded-md px-2 py-1 font-medium', p === page ? 'bg-brand-700 text-white' : 'hover:bg-slate-100')}>{p}</button>
            </span>
          ))}
        <Button size="xs" variant="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </nav>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-slate-200/70', className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading">
      <div className="space-y-2"><Skeleton className="h-7 w-64" /><Skeleton className="h-4 w-96 max-w-full" /></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      <div className="space-y-2 rounded-2xl border border-line bg-white p-4">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-9" />)}</div>
    </div>
  );
}

export function Tooltip({ label, children, side = 'top' }: { label: ReactNode; children: ReactNode; side?: 'top' | 'bottom' }) {
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span role="tooltip" className={cn('pointer-events-none absolute left-1/2 z-50 w-max max-w-64 -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-caption leading-snug font-medium text-white opacity-0 shadow-pop transition group-focus-within/tt:opacity-100 group-hover/tt:opacity-100', side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5')}>
        {label}
      </span>
    </span>
  );
}

export function ErrorState({ title = 'Something went wrong', description, onRetry }: { title?: string; description?: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center rounded-2xl border border-red-200 bg-red-50/60 px-6 py-12 text-center">
      <div className="text-base font-semibold text-red-900">{title}</div>
      {description && <div className="mt-1 max-w-md text-sm text-red-800/80">{description}</div>}
      {onRetry && <Button className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}
