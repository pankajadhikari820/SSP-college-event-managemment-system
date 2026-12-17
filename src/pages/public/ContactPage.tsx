import React, { useState } from 'react';
import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { Panel } from '../../components/ui/primitives';
import { VenueMap } from '../../components/VenueMap';

export function ContactPage() {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8 ssp-fade-up">
        <div>
          <span className="font-script text-xl text-[#6D28D9] block">Campus Support</span>
          <h1 className="text-3xl font-bold text-[#241F5D] mt-0.5">
            Contact{' '}
            <span className="font-editorial italic font-semibold text-[#4F46E5]">
              Student Affairs
            </span>
          </h1>
          <p className="text-sm text-[#52525B] mt-2 max-w-2xl">
            For account provisioning, club registration codes, or certificate verification support,
            reach the SSP Student Activities Office during campus hours.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <Panel glass className="p-6 space-y-5">
            <h2 className="text-base font-bold text-[#241F5D]">SSP Student Activities Cell</h2>
            <div className="space-y-4 text-sm text-[#18181B]">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <span className="pt-1">Academic Block A, Ground Floor, SSP Campus</span>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <span className="pt-1">campus.portal@ssp.edu.in</span>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4" />
                </div>
                <span className="pt-1">+91 (020) 2550-4100 (Ext. 204)</span>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <span className="pt-1">Monday – Saturday, 09:00 AM – 05:30 PM IST</span>
              </div>
            </div>
          </Panel>

          <Panel className="p-4">
            <VenueMap
              lat={coords?.lat ?? null}
              lng={coords?.lng ?? null}
              radiusMeters={120}
              interactive
              venueLabel="Your Selected Campus Pin"
              onChange={(lat, lng) => setCoords({ lat, lng })}
              heightClass="h-60"
            />
          </Panel>
        </div>
      </div>
    </PublicLayout>
  );
}
