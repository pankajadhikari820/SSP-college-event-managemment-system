import React from 'react';
import { PublicLayout } from '../../components/PublicLayout';
import { Panel } from '../../components/ui/primitives';

export function AboutPage() {
  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B88912]">
            About SSP Smart Campus Portal
          </p>
          <h1 className="text-3xl font-bold text-[#312E81] text-balance">
            Structured student activity governance for one unified campus.
          </h1>
          <p className="text-base text-[#64748B] leading-relaxed max-w-3xl">
            SSP – Smart Campus Portal replaces scattered spreadsheets, unverified registration forms,
            and paper attendance sheets with an audited, role-governed platform built exclusively for
            SSP.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-6">
          <Panel className="p-6 space-y-2">
            <h2 className="text-base font-semibold text-[#312E81]">01. Account &amp; Role Integrity</h2>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Every student, faculty coordinator, and administrator holds a single campus account
              provisioned by the SSP Head. Club officer authority is granted strictly through active
              club positions and scoped permissions—never self-assigned.
            </p>
          </Panel>
          <Panel className="p-6 space-y-2">
            <h2 className="text-base font-semibold text-[#312E81]">02. Transparent Approvals</h2>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Club event proposals, practice venue bookings, and participation certificates follow
              server-enforced review workflows where no user can approve their own submission.
            </p>
          </Panel>
          <Panel className="p-6 space-y-2">
            <h2 className="text-base font-semibold text-[#312E81]">03. Verified Attendance</h2>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Attendance windows generate 30-second HMAC-signed QR codes combined with server-side
              Haversine geofencing around the event or practice venue.
            </p>
          </Panel>
          <Panel className="p-6 space-y-2">
            <h2 className="text-base font-semibold text-[#312E81]">04. Public Certificate Trust</h2>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Every issued PDF certificate carries a unique verification ID and QR link allowing
              recruiters and faculty to check validity or revocation status instantaneously.
            </p>
          </Panel>
        </div>
      </div>
    </PublicLayout>
  );
}
