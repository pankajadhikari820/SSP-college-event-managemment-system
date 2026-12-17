import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { SspLogo } from '../../components/SspLogo';
import { Button, FieldLabel, Input, Panel } from '../../components/ui/primitives';
import { useAuth } from '../../lib/authContext';
import { bootstrapFirstAdmin, isBootstrapInitialized } from '../../services/clientRouter';

export function LoginPage() {
  const navigate = useNavigate();
  const { firebaseUser, me, meError, signIn, sendReset, signOut, refreshMe } = useAuth();
  const [mode, setMode] = useState<'signin' | 'reset' | 'bootstrap'>('signin');
  const [bootstrapNeeded, setBootstrapNeeded] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminDepartment, setAdminDepartment] = useState('Administration');
  const [adminPhone, setAdminPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (firebaseUser && me) {
      navigate('/portal', { replace: true });
    }
  }, [firebaseUser, me, navigate]);

  useEffect(() => {
    let active = true;
    void isBootstrapInitialized().then((initialized) => {
      if (active) setBootstrapNeeded(!initialized);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const ok = await signIn(email, password);
      if (ok) {
        toast.success('Signed in to SSP Campus Portal');
        navigate('/portal', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await sendReset(email);
      setResetSent(true);
      toast.success('Password reset email sent. Check your inbox.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Admin password must be at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await bootstrapFirstAdmin({
        name: adminName,
        email,
        password,
        department: adminDepartment,
        phone: adminPhone,
      });
      await refreshMe();
      setBootstrapNeeded(false);
      toast.success('First SSP Head (Admin) account created');
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize Admin account');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid lg:grid-cols-12 gap-8 items-center">
        {/* Institutional ERP Context Column */}
        <div className="lg:col-span-6 space-y-5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#4F46E5]">
            <Lock className="w-4 h-4 text-[#D4A017] shrink-0" />
            Unified Campus Access
          </div>
          <h1 className="text-3xl font-bold text-[#312E81] tracking-tight">
            Sign in to the SSP Smart Campus Portal
          </h1>
          <p className="text-sm text-[#64748B] leading-relaxed">
            One campus account serves students, club officers, faculty coordinators, and SSP
            administrators. Public registration is disabled for security—accounts are provisioned by
            the SSP Head.
          </p>

          <Panel className="p-5 space-y-3 bg-white">
            <div className="flex items-start gap-3 text-xs">
              <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0F172A]">Role-Routed Workspaces</p>
                <p className="text-[#64748B] mt-0.5">
                  Students with active officer positions unlock a Club Workspace switcher automatically.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 text-xs pt-2 border-t border-slate-100">
              <ShieldCheck className="w-4 h-4 text-[#D4A017] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0F172A]">First-Time Password Setup</p>
                <p className="text-[#64748B] mt-0.5">
                  Newly provisioned users without a preset password can request a setup email below.
                </p>
              </div>
            </div>
          </Panel>
        </div>

        {/* Auth Form Card */}
        <div className="lg:col-span-6">
          <Panel className="p-5 sm:p-8 space-y-6 max-w-md mx-auto lg:ml-auto lg:mr-0">
            <div className="flex items-center gap-3">
              <SspLogo className="w-10 h-10 shrink-0" />
              <div>
                <h2 className="text-xl font-bold text-[#312E81]">
                  {mode === 'signin'
                    ? 'Portal Sign In'
                    : mode === 'reset'
                      ? 'Reset Campus Password'
                      : 'First-Time Admin Setup'}
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {mode === 'bootstrap'
                    ? 'One-time setup for the initial SSP Head administrator.'
                    : 'Use your SSP campus email and password.'}
                </p>
              </div>
            </div>

            {meError && firebaseUser && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 space-y-2">
                <p>{meError}</p>
                <Button size="sm" variant="outline" onClick={() => void signOut()}>
                  Sign out of {firebaseUser.email}
                </Button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
              >
                {error}
              </div>
            )}

            {mode === 'signin' ? (
              <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
                <div>
                  <FieldLabel htmlFor="login-email" required>
                    Campus Email
                  </FieldLabel>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@ssp.edu.in"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="login-password" required>
                    Password
                  </FieldLabel>
                  <Input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Signing in...' : 'Sign In'}
                </Button>
                <div className="text-center pt-1 space-y-1">
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setResetSent(false);
                      }}
                      className="min-h-[44px] inline-flex items-center justify-center px-3 text-sm font-medium text-[#4F46E5] hover:text-[#312E81] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-lg cursor-pointer"
                    >
                      First-time setup or forgot password?
                    </button>
                  </div>
                  {bootstrapNeeded && !firebaseUser && (
                    <div className="pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setMode('bootstrap');
                          setError(null);
                        }}
                        className="min-h-[44px] inline-flex items-center justify-center px-3 text-sm font-semibold text-[#B88912] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-lg cursor-pointer"
                      >
                        Initialize First SSP Head (Admin) Account
                      </button>
                    </div>
                  )}
                </div>
              </form>
            ) : mode === 'reset' ? (
              <form onSubmit={(e) => void handleReset(e)} className="space-y-4">
                <div>
                  <FieldLabel htmlFor="reset-email" required>
                    Provisioned Campus Email
                  </FieldLabel>
                  <Input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@ssp.edu.in"
                  />
                </div>
                {resetSent && (
                  <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                    Password reset instructions sent to {email}.
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Sending...' : 'Send Password Reset Email'}
                </Button>
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setError(null);
                    }}
                    className="min-h-[44px] inline-flex items-center justify-center px-3 text-sm font-medium text-[#4F46E5] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-lg cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={(e) => void handleBootstrap(e)} className="space-y-4">
                <div>
                  <FieldLabel htmlFor="admin-name" required>
                    Full Name
                  </FieldLabel>
                  <Input
                    id="admin-name"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Dr. Kavita Rao"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="admin-email" required>
                    Admin Email
                  </FieldLabel>
                  <Input
                    id="admin-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@ssp.edu.in"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="admin-password" required>
                    Password (min 8 chars)
                  </FieldLabel>
                  <Input
                    id="admin-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Choose a strong password"
                  />
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="admin-dept">Department</FieldLabel>
                    <Input
                      id="admin-dept"
                      value={adminDepartment}
                      onChange={(e) => setAdminDepartment(e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="admin-phone">Phone</FieldLabel>
                    <Input
                      id="admin-phone"
                      value={adminPhone}
                      onChange={(e) => setAdminPhone(e.target.value)}
                      placeholder="+91 ..."
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Creating Admin...' : 'Create First Admin Account'}
                </Button>
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setError(null);
                    }}
                    className="min-h-[44px] inline-flex items-center justify-center px-3 text-sm font-medium text-[#4F46E5] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-lg cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}
          </Panel>
        </div>
      </div>
    </PublicLayout>
  );
}
