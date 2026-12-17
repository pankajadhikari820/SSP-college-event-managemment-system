import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Radio,
  X,
} from 'lucide-react';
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
        'bg-gradient-to-b from-[#554CEB] to-[#4338CA] text-white shadow-[0_1px_2px_rgba(49,46,129,0.22),inset_0_1px_0_rgba(255,255,255,0.18)] hover:from-[#4F46E5] hover:to-[#3730A3] hover:shadow-[0_4px_12px_rgba(79,70,229,0.24)] active:translate-y-[0.5px] focus-visible:ring-[#4F46E5] disabled:from-stone-300 disabled:to-stone-300 disabled:text-stone-500 disabled:shadow-none',
      indigo:
        'bg-gradient-to-b from-[#3730A3] to-[#241F5D] text-white shadow-[0_1px_2px_rgba(24,24,27,0.22),inset_0_1px_0_rgba(255,255,255,0.14)] hover:from-[#312E81] hover:to-[#1B1745] focus-visible:ring-[#312E81] disabled:from-stone-300 disabled:to-stone-300',
      secondary:
        'bg-[#D4A017] text-[#18181B] font-semibold shadow-xs hover:bg-[#BE8E12] focus-visible:ring-[#D4A017]',
      outline:
        'border border-[#E2DFEB] bg-white text-[#18181B] shadow-[0_1px_2px_rgba(24,24,27,0.03)] hover:bg-[#F7F5FC] hover:border-[#C9C2DF] hover:text-[#241F5D] focus-visible:ring-[#4F46E5]',
      ghost:
        'text-[#52525B] hover:bg-[#F3F1FA] hover:text-[#241F5D] focus-visible:ring-[#4F46E5]',
      danger:
        'bg-rose-600 text-white shadow-xs hover:bg-rose-700 focus-visible:ring-rose-600',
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
          'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF8F5]',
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
      'w-full min-h-[44px] rounded-xl border border-[#E2DFEB] bg-white px-3.5 text-base text-[#18181B] placeholder:text-[#9CA3AF] transition-all duration-150 focus:border-[#4F46E5] focus:outline-none focus:ring-3 focus:ring-[#4F46E5]/12 disabled:bg-stone-100 disabled:text-[#71717A]',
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
      'w-full min-h-[92px] rounded-xl border border-[#E2DFEB] bg-white px-3.5 py-2.5 text-base text-[#18181B] placeholder:text-[#9CA3AF] transition-all duration-150 focus:border-[#4F46E5] focus:outline-none focus:ring-3 focus:ring-[#4F46E5]/12 disabled:bg-stone-100',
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
      'w-full min-h-[44px] rounded-xl border border-[#E2DFEB] bg-white px-3.5 text-base text-[#18181B] transition-all duration-150 focus:border-[#4F46E5] focus:outline-none focus:ring-3 focus:ring-[#4F46E5]/12 disabled:bg-stone-100',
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
    <label htmlFor={htmlFor} className="block text-xs font-semibold tracking-wide text-[#27272A] mb-1.5">
      {children}
      {required && <span className="text-rose-600 ml-0.5">*</span>}
    </label>
  );
}

export function Panel({
  className,
  glass = false,
  children,
}: {
  className?: string;
  glass?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        glass
          ? 'ssp-glass-panel rounded-2xl'
          : 'bg-white border border-[#E6E3EE] rounded-2xl shadow-[0_1px_2px_rgba(24,24,27,0.03),0_8px_24px_rgba(49,46,129,0.035)]',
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
  tone = 'indigo',
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  tone?: 'indigo' | 'violet' | 'amber' | 'emerald';
}) {
  const toneStyles: Record<'indigo' | 'violet' | 'amber' | 'emerald', string> = {
    indigo: 'bg-[#EEF2FF] text-[#4F46E5] border-[#DCE2FF]',
    violet: 'bg-[#F5F0FF] text-[#6D28D9] border-[#E9D5FF]',
    amber: 'bg-amber-50 text-[#B45309] border-amber-200/80',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  };

  return (
    <Panel className="p-5 flex flex-col justify-between gap-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#CFC9E2] hover:shadow-[0_10px_28px_rgba(49,46,129,0.075)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#71717A] truncate">{label}</p>
          <p className="text-2xl sm:text-[28px] font-bold text-[#18181B] mt-1.5 tabular-nums tracking-tight leading-none">
            {value}
          </p>
          {hint && <p className="text-xs text-[#71717A] mt-2 leading-relaxed">{hint}</p>}
        </div>
        {icon && (
          <div
            className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border',
              toneStyles[tone],
            )}
          >
            {icon}
          </div>
        )}
      </div>
      {action && <div className="pt-2.5 border-t border-[#F0EEF6]">{action}</div>}
    </Panel>
  );
}

export function StatusText({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const label = status.replace(/_/g, ' ');

  if (normalized === 'ongoing') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] px-2.5 py-0.5 text-xs font-semibold text-[#3730A3] capitalize whitespace-nowrap">
        <Radio className="w-3.5 h-3.5 shrink-0 text-[#4F46E5]" />
        Live Ongoing
      </span>
    );
  }

  if (normalized === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-stone-100 border border-stone-200 px-2.5 py-0.5 text-xs font-medium text-stone-700 capitalize whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-stone-500" />
        Completed
      </span>
    );
  }

  if (
    ['approved', 'published', 'issued', 'valid', 'registered', 'active', 'created'].includes(
      normalized,
    )
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50/90 border border-emerald-200/80 px-2.5 py-0.5 text-xs font-medium text-emerald-800 capitalize whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
        {label}
      </span>
    );
  }

  if (
    [
      'pending',
      'first_login_pending',
      'pending_faculty',
      'pending_admin',
      'pending_coordinator',
      'waitlisted',
      'info_requested',
      'changes_requested',
      'repaired',
      'skipped',
    ].includes(normalized)
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50/90 border border-amber-200/80 px-2.5 py-0.5 text-xs font-medium text-amber-800 capitalize whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0 text-amber-600" />
        {label}
      </span>
    );
  }

  if (['rejected', 'revoked', 'suspended', 'cancelled', 'disabled', 'failed', 'error'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50/90 border border-rose-200/80 px-2.5 py-0.5 text-xs font-medium text-rose-700 capitalize whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
        {label}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5F3FA] border border-[#E4E0EE] px-2.5 py-0.5 text-xs font-medium text-[#52525B] capitalize whitespace-nowrap">
      <Info className="w-3.5 h-3.5 shrink-0 text-[#71717A]" />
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
        <DialogPrimitive.Overlay className="ssp-overlay-enter fixed inset-0 z-50 bg-[#18181B]/45 backdrop-blur-[3px]" />
        <DialogPrimitive.Content
          className={cn(
            'ssp-dialog-enter fixed bottom-0 left-0 right-0 sm:bottom-auto sm:left-1/2 sm:top-1/2 z-50 w-full sm:w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 rounded-t-3xl sm:rounded-2xl border border-[#E6E3EE] bg-white p-5 sm:p-6 shadow-[0_24px_64px_rgba(24,24,27,0.18)] max-h-[88dvh] sm:max-h-[90vh] overflow-y-auto focus:outline-none',
            maxWidth,
          )}
        >
          <div className="sm:hidden w-10 h-1 rounded-full bg-stone-300 mx-auto mb-3.5" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3 pb-4 mb-5 border-b border-[#F0EEF6]">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-lg font-bold text-[#241F5D] break-words">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="text-sm text-[#71717A] mt-1 break-words leading-relaxed">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              aria-label="Close dialog"
              title="Close dialog"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-[#71717A] hover:bg-[#F5F3FF] hover:text-[#241F5D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] shrink-0 cursor-pointer transition-colors"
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
    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#EFECF6] text-xs sm:text-sm text-[#71717A]">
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
        <span className="px-2.5 tabular-nums text-xs font-semibold text-[#18181B]">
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
          className="h-16 rounded-2xl bg-white border border-[#E6E3EE] px-4 flex items-center justify-between gap-4 animate-pulse"
        >
          <div className="space-y-2.5 flex-1 min-w-0">
            <div className="h-3.5 w-1/3 rounded-md bg-[#ECEAF4]" />
            <div className="h-2.5 w-1/2 rounded-md bg-[#F4F2FA]" />
          </div>
          <div className="h-7 w-20 rounded-lg bg-[#F4F2FA] shrink-0" />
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
    <div className="rounded-2xl border border-dashed border-[#D8D4E6] bg-white/85 px-6 py-12 text-center">
      {icon && (
        <div className="w-11 h-11 rounded-2xl bg-[#EEF2FF] border border-[#DCE2FF] text-[#4F46E5] flex items-center justify-center mx-auto mb-3.5">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-[#18181B]">{title}</h3>
      <p className="text-sm text-[#71717A] mt-1.5 max-w-md mx-auto leading-relaxed">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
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
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-800"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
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
