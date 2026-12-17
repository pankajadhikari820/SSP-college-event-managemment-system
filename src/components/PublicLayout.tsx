import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { SspLogo } from './SspLogo';
import { Button } from './ui/primitives';
import { useAuth } from '../lib/authContext';

const PUBLIC_NAV = [
  { to: '/', label: 'Home' },
  { to: '/clubs', label: 'Clubs' },
  { to: '/events', label: 'Events' },
  { to: '/verify', label: 'Verify' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { firebaseUser, me } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
          <Link to="/" className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink">
            <SspLogo className="w-8 h-8 shrink-0" />
            <div className="leading-tight min-w-0">
              <span className="text-sm sm:text-base font-bold tracking-tight text-[#312E81] block truncate">
                SSP Campus Portal
              </span>
              <span className="text-xs font-medium text-[#64748B] hidden sm:block truncate">
                Student Activities ERP
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#64748B]" aria-label="Public navigation">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `min-h-[44px] inline-flex items-center whitespace-nowrap shrink-0 transition-colors hover:text-[#312E81] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-md px-1 ${
                    isActive
                      ? 'text-[#312E81] font-semibold underline underline-offset-8 decoration-2 decoration-[#4F46E5]'
                      : ''
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {firebaseUser && me ? (
              <Link to="/portal">
                <Button size="sm">Open Portal</Button>
              </Link>
            ) : (
              <Link to="/login">
                <Button size="sm">Sign In</Button>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#0F172A] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
              aria-label="Toggle navigation menu"
              title={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            className="md:hidden border-t border-slate-200 bg-white px-4 py-3 flex flex-col gap-1"
            aria-label="Mobile navigation"
          >
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `min-h-[44px] flex items-center px-3 rounded-lg text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                    isActive
                      ? 'bg-indigo-50 text-[#312E81]'
                      : 'text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main className="flex-1 min-w-0">{children}</main>

      <footer className="bg-[#312E81] text-indigo-100 border-t border-indigo-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <SspLogo className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold text-white">SSP – Smart Campus Portal</p>
              <p className="text-xs text-indigo-200/85 mt-0.5">
                Clubs, events, verified attendance, and digital certificates for SSP Campus.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-indigo-200">
            <Link to="/clubs" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">Clubs</Link>
            <Link to="/events" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">Events</Link>
            <Link to="/verify" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">Verify Certificate</Link>
            <Link to="/about" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">About</Link>
            <Link to="/contact" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">Contact</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
