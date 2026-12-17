import React from 'react';
import { Award, CheckCircle2, QrCode, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { Panel } from '../../components/ui/primitives';

export function AboutPage() {
  const pillars = [
    {
      num: '01',
      title: 'Account & Role Integrity',
      body: 'Every student, faculty coordinator, and administrator holds a single campus account provisioned by the SSP Head. Club officer authority is granted strictly through active club positions and scoped permissions—never self-assigned.',
      icon: ShieldCheck,
    },
    {
      num: '02',
      title: 'Transparent Approvals',
      body: 'Club event proposals, practice venue bookings, and participation certificates follow server-enforced review workflows where no user can approve their own submission.',
      icon: CheckCircle2,
    },
    {
      num: '03',
      title: 'Verified Attendance',
      body: 'Attendance windows generate 30-second HMAC-signed QR codes combined with server-side Haversine geofencing around the event or practice venue.',
      icon: QrCode,
    },
    {
      num: '04',
      title: 'Public Certificate Trust',
      body: 'Every issued PDF certificate carries a unique verification ID and QR link allowing recruiters and faculty to check validity or revocation status instantaneously.',
      icon: Award,
    },
  ];

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8 ssp-fade-up">
        <div className="space-y-3">
          <span className="font-script text-xl text-[#6D28D9] block">Institutional Architecture</span>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#241F5D] text-balance leading-tight">
            Structured student activity governance for{' '}
            <span className="font-editorial italic font-semibold text-[#4F46E5]">
              one unified campus.
            </span>
          </h1>
          <p className="text-base text-[#52525B] leading-relaxed max-w-3xl">
            SSP – Smart Campus Portal replaces scattered spreadsheets, unverified registration forms,
            and paper attendance sheets with an audited, role-governed platform built exclusively for
            SSP.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-6">
          {pillars.map((item) => {
            const Icon = item.icon;
            return (
              <Panel
                key={item.num}
                className="p-6 space-y-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#CFC9E2] hover:shadow-[0_12px_32px_rgba(49,46,129,0.07)]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#4F46E5]">{item.num}</span>
                  <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <h2 className="text-base font-bold text-[#241F5D]">{item.title}</h2>
                <p className="text-sm text-[#52525B] leading-relaxed">{item.body}</p>
              </Panel>
            );
          })}
        </div>
      </div>
    </PublicLayout>
  );
}
