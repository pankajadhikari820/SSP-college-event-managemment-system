import React from 'react';

export function AmbientBackdrop({ variant = 'portal' }: { variant?: 'portal' | 'public' }) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      <div
        className={`ssp-ambient-orb-a absolute -top-32 ${
          variant === 'public' ? 'right-[-8%] w-[520px] h-[520px]' : 'right-[4%] w-[440px] h-[440px]'
        } rounded-full bg-[radial-gradient(circle,rgba(199,210,254,0.42)_0%,rgba(233,213,255,0.22)_48%,transparent_72%)] blur-3xl`}
      />
      <div
        className={`ssp-ambient-orb-b absolute ${
          variant === 'public'
            ? 'top-[38%] left-[-10%] w-[460px] h-[460px]'
            : 'bottom-[-14%] left-[14%] w-[420px] h-[420px]'
        } rounded-full bg-[radial-gradient(circle,rgba(219,234,254,0.38)_0%,rgba(224,231,255,0.18)_52%,transparent_74%)] blur-3xl`}
      />
    </div>
  );
}
