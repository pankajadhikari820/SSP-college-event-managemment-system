import React, { useState } from 'react';
import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { Panel } from '../../components/ui/primitives';
import { VenueMap } from '../../components/VenueMap';

export function ContactPage() {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4A017]">
            Campus Support
          </p>
          <h1 className="text-3xl font-bold text-[#312E81] mt-1">Contact Student Affairs</h1>
          <p className="text-sm text-[#64748B] mt-2 max-w-2xl">
            For account provisioning, club registration codes, or certificate verification support,
            reach the SSP Student Activities Office during campus hours.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <Panel className="p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#312E81]">SSP Student Activities Cell</h2>
            <div className="space-y-3 text-sm text-[#0F172A]">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#4F46E5] shrink-0 mt-1" />
                <span>Academic Block A, Ground Floor, SSP Campus</span>
              </div>
              <div className="flex items-start gap-3">
                <Mail className="w-4 h-4 text-[#4F46E5] shrink-0 mt-1" />
                <span>campus.portal@ssp.edu.in</span>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-[#4F46E5] shrink-0 mt-1" />
                <span>+91 (020) 2550-4100 (Ext. 204)</span>
              </div>
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#4F46E5] shrink-0 mt-1" />
                <span>Monday – Saturday, 09:00 AM – 05:30 PM IST</span>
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
