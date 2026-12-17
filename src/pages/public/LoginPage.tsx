import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { SspLogo } from '../../components/SspLogo';
import { Button, FieldLabel, Input, Panel } from '../../components/ui/primitives';
import { formatFirebaseAuthError } from '../../lib/firebase';
import { useAuth } from '../../lib/authContext';
import { bootstrapFirstAdmin, isBootstrapInitialized } from '../../services/clientRouter';
import { requiresFirstLoginPasswordSetup } from '../../services/helpers';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const passwordSetupComplete = searchParams.get('setup') === 'complete';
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
      if (requiresFirstLoginPasswordSetup(me.profile)) {
        navigate('/first-login-password', { replace: true });
      } else {
        navigate('/portal', { replace: true });
      }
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
      const result = await signIn(email, password);
      if (result.ok) {
        if (result.requiresPasswordSetup) {
          toast.info('Please set a new personal password to activate your account.');
          navigate('/first-login-password', { replace: true });
        } else {
          toast.success('Signed in to SSP Campus Portal');
          navigate('/portal', { replace: true });
        }
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Invalid email or password.'));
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
      setError(formatFirebaseAuthError(err, 'Unable to send reset email.'));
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
      setError(formatFirebaseAuthError(err, 'Unable to initialize Admin account.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="relative overflow-hidden">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid lg:grid-cols-12 gap-10 items-center">
          {/* Institutional Editorial Context Column */}
          <div className="lg:col-span-6 space-y-6 ssp-fade-up">
            <div className="space-y-2">
              <span className="font-script text-2xl text-[#6D28D9] block leading-none">
                One Unified Campus Account
              </span>
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#52525B]">
                <Lock className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" />
                Provisioned Portal Access
              </div>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-[#18181B] tracking-tight leading-tight">
              Sign in to the{' '}
              <span className="font-editorial italic font-semibold text-[#4F46E5]">
                SSP Smart Campus
              </span>{' '}
              Portal
            </h1>
            <p className="text-sm sm:text-base text-[#52525B] leading-relaxed">
              One campus account serves students, club officers, faculty coordinators, and SSP
              administrators. Public self-signup is closed—accounts are provisioned by the SSP Head.
            </p>

            <Panel glass className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3 text-xs">
                <div className="w-8 h-8 rounded-xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-semibold text-[#18181B] text-sm">Role-Routed Workspaces</p>
                  <p className="text-[#52525B] mt-0.5 leading-relaxed">
                    Students with active club officer roles unlock a dedicated Club Workspace
                    switcher automatically.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 text-xs pt-4 border-t border-[#E6E3EE]/80">
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-[#B45309] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-semibold text-[#18181B] text-sm">First-Time Password Setup</p>
                  <p className="text-[#52525B] mt-0.5 leading-relaxed">
                    Newly created student, teacher, and staff accounts sign in with their registered
                    email and temporary password <span className="font-mono font-semibold text-[#18181B]">admin123</span>,
                    then set a personal password before entering the portal.
                  </p>
                </div>
              </div>
            </Panel>
          </div>

          {/* Auth Form Card */}
          <div className="lg:col-span-6 ssp-fade-up">
            <Panel className="p-6 sm:p-8 space-y-6 max-w-md mx-auto lg:ml-auto lg:mr-0 shadow-[0_18px_48px_rgba(49,46,129,0.08)]">
              <div className="flex items-center gap-3.5 pb-4 border-b border-[#F1EFF6]">
                <SspLogo className="w-11 h-11 shrink-0" />
                <div>
                  <h2 className="text-xl font-bold text-[#241F5D]">
                    {mode === 'signin'
                      ? 'Portal Sign In'
                      : mode === 'reset'
                        ? 'Reset Campus Password'
                        : 'First-Time Admin Setup'}
                  </h2>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    {mode === 'bootstrap'
                      ? 'One-time setup for the initial SSP Head administrator.'
                      : 'Use your SSP campus email and password.'}
                  </p>
                </div>
              </div>

              {meError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 space-y-2"
                >
                  <p className="font-medium">{meError}</p>
                  {firebaseUser && (
                    <Button size="sm" variant="outline" onClick={() => void signOut()}>
                      Sign out of {firebaseUser.email}
                    </Button>
                  )}
                </div>
              )}

              {passwordSetupComplete && mode === 'signin' && !error && (
                <div
                  role="status"
                  className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Password saved! Sign in below using your registered email and your newly created password.
                  </span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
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
                  <Button type="submit" size="lg" className="w-full" disabled={submitting}>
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
                        className="min-h-[44px] inline-flex items-center justify-center px-3 text-sm font-medium text-[#4F46E5] hover:text-[#241F5D] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-xl cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    {bootstrapNeeded && !firebaseUser && (
                      <div className="pt-2 border-t border-[#F1EFF6]">
                        <button
                          type="button"
                          onClick={() => {
                            setMode('bootstrap');
                            setError(null);
                          }}
                          className="min-h-[44px] inline-flex items-center justify-center px-3 text-sm font-semibold text-[#B45309] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-xl cursor-pointer"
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
                    <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3">
                      Password reset instructions sent to {email}.
                    </p>
                  )}
                  <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                    {submitting ? 'Sending...' : 'Send Password Reset Email'}
                  </Button>
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setError(null);
                      }}
                      className="min-h-[44px] inline-flex items-center justify-center px-3 text-sm font-medium text-[#4F46E5] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-xl cursor-pointer"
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
                  <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                    {submitting ? 'Creating Admin...' : 'Create First Admin Account'}
                  </Button>
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setError(null);
                      }}
                      className="min-h-[44px] inline-flex items-center justify-center px-3 text-sm font-medium text-[#4F46E5] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-xl cursor-pointer"
                    >
                      Back to Sign In
                    </button>
                  </div>
                </form>
              )}
            </Panel>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
