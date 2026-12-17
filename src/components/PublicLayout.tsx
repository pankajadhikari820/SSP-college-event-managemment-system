import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowUpRight, Menu, X } from 'lucide-react';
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
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#18181B]">
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/90 backdrop-blur-md border-b border-[#E7E5EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <Link to="/" className="flex items-center gap-2.5 min-w-0 shrink group">
            <SspLogo className="w-9 h-9 shrink-0 transition-transform duration-200 group-hover:scale-[1.03]" />
            <div className="leading-tight min-w-0">
              <span className="text-sm sm:text-base font-bold tracking-tight text-[#241F5D] block truncate">
                SSP Campus Portal
              </span>
              <span className="text-[11px] font-medium text-[#71717A] hidden sm:block truncate">
                Events &amp; Student Life
              </span>
            </div>
          </Link>

          <nav
            className="hidden md:flex items-center gap-1 lg:gap-2 text-sm font-medium text-[#52525B]"
            aria-label="Public navigation"
          >
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `min-h-[44px] inline-flex items-center px-3 rounded-xl whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                    isActive
                      ? 'bg-[#EEF2FF] text-[#312E81] font-semibold'
                      : 'hover:text-[#241F5D] hover:bg-[#F3F1FA]'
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
                <Button size="sm">
                  Open Portal
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                </Button>
              </Link>
            ) : (
              <Link to="/login">
                <Button size="sm">
                  Sign In
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                </Button>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-[#18181B] hover:bg-[#F3F1FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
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
            className="md:hidden border-t border-[#E7E5EC] bg-white px-4 py-3 flex flex-col gap-1 shadow-lg"
            aria-label="Mobile navigation"
          >
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `min-h-[44px] flex items-center px-3.5 rounded-xl text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                    isActive
                      ? 'bg-[#EEF2FF] text-[#312E81] font-semibold'
                      : 'text-[#52525B] hover:bg-[#F7F5FC] hover:text-[#18181B]'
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

      <footer className="bg-gradient-to-br from-[#241F5D] via-[#2A246A] to-[#1A1647] text-indigo-100 border-t border-indigo-950/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <SspLogo className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold text-white text-base">SSP – Smart Campus Portal</p>
              <p className="text-xs sm:text-sm text-indigo-200/80 mt-0.5 max-w-md leading-relaxed">
                Official campus portal for student clubs, curated events, verified geofenced
                attendance, and digital participation certificates.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-indigo-200">
            <Link to="/clubs" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
              Clubs
            </Link>
            <Link to="/events" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
              Events
            </Link>
            <Link to="/verify" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
              Verify Certificate
            </Link>
            <Link to="/about" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
              About
            </Link>
            <Link to="/contact" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
              Contact
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
