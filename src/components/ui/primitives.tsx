import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Info, X } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'indigo' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-[#4F46E5] text-white shadow-xs hover:bg-[#4338CA] focus-visible:ring-[#4F46E5] disabled:bg-slate-300 disabled:text-slate-500',
      indigo:
        'bg-[#312E81] text-white shadow-xs hover:bg-[#252367] focus-visible:ring-[#312E81] disabled:bg-slate-300',
      secondary:
        'bg-[#D4A017] text-[#0F172A] font-semibold shadow-xs hover:bg-[#B88912] focus-visible:ring-[#D4A017]',
      outline:
        'border border-slate-200 bg-white text-[#0F172A] shadow-xs hover:bg-slate-50 hover:border-slate-300 focus-visible:ring-[#4F46E5]',
      ghost: 'text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A] focus-visible:ring-[#4F46E5]',
      danger: 'bg-red-600 text-white shadow-xs hover:bg-red-700 focus-visible:ring-red-600',
    };
    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'min-h-[44px] min-w-[44px] px-3.5 text-sm',
      md: 'min-h-[44px] min-w-[44px] px-4 text-sm',
      lg: 'min-h-[48px] min-w-[44px] px-5 text-base',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'w-full min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 text-base text-[#0F172A] placeholder:text-slate-400 transition-colors focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 disabled:bg-slate-100 disabled:text-[#64748B]',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full min-h-[88px] rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-base text-[#0F172A] placeholder:text-slate-400 transition-colors focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 disabled:bg-slate-100',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const SelectInput = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'w-full min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 text-base text-[#0F172A] transition-colors focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 disabled:bg-slate-100',
      className,
    )}
    {...props}
  >
    {children}
  </select>
));
SelectInput.displayName = 'SelectInput';

export function FieldLabel({
  htmlFor,
  children,
  required,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-semibold text-[#0F172A] mb-1.5">
      {children}
      {required && <span className="text-red-600 ml-0.5">*</span>}
    </label>
  );
}

export function Panel({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  action,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <Panel className="p-5 flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#64748B] truncate">{label}</p>
          <p className="text-2xl font-bold text-[#0F172A] mt-1.5 tabular-nums tracking-tight">
            {value}
          </p>
          {hint && <p className="text-xs text-[#64748B] mt-1">{hint}</p>}
        </div>
        {icon && (
          <div className="w-9 h-9 rounded-lg bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center shrink-0 border border-[#E0E7FF]">
            {icon}
          </div>
        )}
      </div>
      {action && <div className="pt-2 border-t border-slate-100">{action}</div>}
    </Panel>
  );
}

export function StatusText({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const label = status.replace(/_/g, ' ');
  if (
    ['approved', 'published', 'issued', 'valid', 'registered', 'active', 'completed', 'created'].includes(
      normalized,
    )
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-xs font-medium text-emerald-700 capitalize whitespace-nowrap">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        {label}
      </span>
    );
  }
  if (
    [
      'pending',
      'pending_faculty',
      'pending_admin',
      'pending_coordinator',
      'waitlisted',
      'info_requested',
      'changes_requested',
      'ongoing',
      'repaired',
      'skipped',
    ].includes(normalized)
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 border border-amber-200/80 px-2 py-0.5 text-xs font-medium text-amber-800 capitalize whitespace-nowrap">
        <Info className="w-4 h-4 shrink-0" />
        {label}
      </span>
    );
  }
  if (['rejected', 'revoked', 'suspended', 'cancelled', 'disabled', 'failed', 'error'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-red-50 border border-red-200/80 px-2 py-0.5 text-xs font-medium text-red-700 capitalize whitespace-nowrap">
        <AlertCircle className="w-4 h-4 shrink-0" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-medium text-[#64748B] capitalize whitespace-nowrap">
      {label}
    </span>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px]" />
        <DialogPrimitive.Content
          className={cn(
            'fixed bottom-0 left-0 right-0 sm:bottom-auto sm:left-1/2 sm:top-1/2 z-50 w-full sm:w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xl max-h-[88dvh] sm:max-h-[90vh] overflow-y-auto focus:outline-none',
            maxWidth,
          )}
        >
          <div className="sm:hidden w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-lg font-bold text-[#312E81] break-words">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="text-sm text-[#64748B] mt-1 break-words">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              aria-label="Close dialog"
              title="Close dialog"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} description={description} maxWidth="max-w-md">
      <div className="flex items-center justify-end gap-3 mt-4">
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
          Cancel
        </Button>
        <Button
          variant={destructive ? 'danger' : 'primary'}
          onClick={() => void onConfirm()}
          disabled={loading}
        >
          {loading ? 'Processing...' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function PaginationBar({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 text-xs sm:text-sm text-[#64748B]">
      <span className="tabular-nums">
        Showing {Math.min((page - 1) * pageSize + 1, total)}–{Math.min(page * pageSize, total)} of{' '}
        {total}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="w-4 h-4" />
          Previous
        </Button>
        <span className="px-2 tabular-nums text-xs font-medium text-[#0F172A]">
          Page {page} of {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}

export function LoadingRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-14 rounded-xl bg-white border border-slate-200/80 px-4 flex items-center justify-between gap-4 animate-pulse"
        >
          <div className="space-y-2 flex-1 min-w-0">
            <div className="h-3.5 w-1/3 rounded bg-slate-200/70" />
            <div className="h-2.5 w-1/2 rounded bg-slate-100" />
          </div>
          <div className="h-6 w-20 rounded bg-slate-100 shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      {icon && (
        <div className="w-10 h-10 rounded-lg bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center mx-auto mb-3">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-[#0F172A]">{title}</h3>
      <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
        <span className="break-words">{message}</span>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
