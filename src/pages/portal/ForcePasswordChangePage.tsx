import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { AmbientBackdrop } from '../../components/AmbientBackdrop';
import { SspLogo } from '../../components/SspLogo';
import { Button, FieldLabel, Input, Panel } from '../../components/ui/primitives';
import { useAuth } from '../../lib/authContext';
import { DEFAULT_INITIAL_PASSWORD, formatFirebaseAuthError } from '../../lib/firebase';

export function ForcePasswordChangePage() {
  const navigate = useNavigate();
  const { me, firstLoginAuthPasswordUpdated, changeFirstLoginPassword, signOut } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [needsReauth, setNeedsReauth] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!me) return null;
  if (me.profile.role === 'admin') {
    return <Navigate to="/portal" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = newPassword.trim();
    if (!firstLoginAuthPasswordUpdated) {
      if (trimmed.length < 8) {
        setError('New password must be at least 8 characters long.');
        return;
      }
      if (trimmed === DEFAULT_INITIAL_PASSWORD) {
        setError(`New password cannot be "${DEFAULT_INITIAL_PASSWORD}". Choose a personal password.`);
        return;
      }
      if (trimmed !== confirmPassword.trim()) {
        setError('New password and confirmation do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      await changeFirstLoginPassword(
        trimmed,
        needsReauth ? currentPassword : DEFAULT_INITIAL_PASSWORD,
      );
      toast.success('Password saved! Sign in with your new password to access your dashboard.');
      navigate('/login?setup=complete', { replace: true });
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'REAUTH_REQUIRED') {
        setNeedsReauth(true);
      }
      setError(formatFirebaseAuthError(err, 'Unable to update password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-[#FAF8F5] p-4 sm:p-6">
      <AmbientBackdrop variant="public" />
      <Panel className="relative z-10 ssp-fade-up max-w-md w-full p-6 sm:p-8 space-y-6 shadow-[0_20px_52px_rgba(49,46,129,0.09)]">
        <div className="flex items-center gap-3.5 pb-4 border-b border-[#F1EFF6]">
          <SspLogo className="w-11 h-11 shrink-0" />
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#4F46E5]">
              <ShieldCheck className="w-4 h-4 text-[#D4A017] shrink-0" />
              First-Login Security Check
            </div>
            <h1 className="text-xl font-bold text-[#241F5D] mt-0.5">
              {firstLoginAuthPasswordUpdated ? 'Complete Account Activation' : 'Set New Password'}
            </h1>
          </div>
        </div>

        <div className="rounded-2xl border border-[#DCE2FF] bg-[#EEF2FF]/65 p-4 text-xs text-[#241F5D] space-y-1">
          <p className="font-semibold">
            Signed in as {me.profile.name} ({me.profile.email})
          </p>
          <p className="text-[#52525B] leading-relaxed">
            {firstLoginAuthPasswordUpdated
              ? 'Your new login password has already been saved in Firebase Authentication. Click below to finish activating your campus profile.'
              : `Your account was provisioned with the temporary password. Choose a personal password (minimum 8 characters, not "${DEFAULT_INITIAL_PASSWORD}") before accessing any campus portal features.`}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {!firstLoginAuthPasswordUpdated && (
            <>
              {needsReauth && (
                <div>
                  <FieldLabel htmlFor="current-password" required>
                    Current Password
                  </FieldLabel>
                  <Input
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter your current password"
                  />
                </div>
              )}

              <div>
                <FieldLabel htmlFor="new-password" required>
                  New Password
                </FieldLabel>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                />
              </div>

              <div>
                <FieldLabel htmlFor="confirm-password" required>
                  Confirm New Password
                </FieldLabel>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                />
              </div>
            </>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            <KeyRound className="w-4 h-4 shrink-0" />
            {submitting
              ? 'Activating Account...'
              : firstLoginAuthPasswordUpdated
                ? 'Complete Account Activation'
                : 'Save Password'}
          </Button>
        </form>

        <div className="pt-3 border-t border-[#F1EFF6] flex items-center justify-between text-xs text-[#71717A]">
          <span className="capitalize">Role: {me.profile.role}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void signOut().then(() => navigate('/login'))}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            Sign Out
          </Button>
        </div>
      </Panel>
    </div>
  );
}
