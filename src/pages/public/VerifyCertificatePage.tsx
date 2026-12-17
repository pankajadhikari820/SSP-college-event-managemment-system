import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertTriangle, Award, CheckCircle2, Download, Search, XCircle } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { Button, Input, Panel } from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { downloadCertificatePdf } from '../../lib/certificatePdf';
import { formatISTDate } from '../../shared/ist';
import type { PublicCertificateView } from '../../shared/types';

export function VerifyCertificatePage() {
  const { certificateNumber: routeCertNum } = useParams<{ certificateNumber?: string }>();
  const [certInput, setCertInput] = useState(routeCertNum ?? '');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    status: 'valid' | 'revoked' | 'not_found';
    certificate: PublicCertificateView | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const verifyId = async (rawId: string) => {
    const cleaned = rawId.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{
        status: 'valid' | 'revoked';
        certificate: PublicCertificateView;
      }>(`/api/public/certificates/${encodeURIComponent(cleaned)}`, { skipAuth: true });
      setResult({ status: data.status, certificate: data.certificate });
    } catch (err) {
      if (err instanceof Error && 'status' in err && (err as { status: number }).status === 404) {
        setResult({ status: 'not_found', certificate: null });
      } else {
        setError(err instanceof Error ? err.message : 'Unable to verify certificate');
        setResult(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (routeCertNum) {
      setCertInput(routeCertNum);
      void verifyId(routeCertNum);
    }
  }, [routeCertNum]);

  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-6 ssp-fade-up">
        <div className="space-y-2">
          <span className="font-script text-xl text-[#6D28D9] block leading-none">
            Authentic Academic Records
          </span>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#4F46E5]">
            <Award className="w-4 h-4 text-[#D4A017]" />
            Credential Verification
          </div>
          <h1 className="text-3xl font-bold text-[#241F5D]">
            Public Certificate{' '}
            <span className="font-editorial italic font-semibold text-[#4F46E5]">
              Verification
            </span>
          </h1>
          <p className="text-sm text-[#52525B]">
            Enter an SSP Certificate ID (for example{' '}
            <span className="font-mono text-[#18181B]">SSP-CERT-XXXXXX</span>) to verify
            authenticity and current status.
          </p>
        </div>

        <Panel glass className="p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verifyId(certInput);
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <Input
              value={certInput}
              onChange={(e) => setCertInput(e.target.value)}
              placeholder="SSP-CERT-XXXXXX"
              className="font-mono uppercase"
              aria-label="Certificate ID"
            />
            <Button type="submit" disabled={loading || !certInput.trim()}>
              <Search className="w-4 h-4" />
              {loading ? 'Verifying...' : 'Verify Certificate'}
            </Button>
          </form>
        </Panel>

        {error && (
          <Panel className="p-4 border-rose-200 bg-rose-50 text-sm text-rose-800">{error}</Panel>
        )}

        {result && result.status === 'not_found' && (
          <Panel className="p-6 border-rose-200 bg-rose-50/70 flex items-start gap-3">
            <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-rose-900">Certificate Not Found</h2>
              <p className="text-sm text-rose-700 mt-1">
                No issued SSP certificate matches this identifier. Check the ID and try again.
              </p>
            </div>
          </Panel>
        )}

        {result && result.certificate && (
          <Panel
            className={`p-6 sm:p-7 space-y-5 ${
              result.status === 'valid' ? 'border-emerald-200' : 'border-amber-300'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                {result.status === 'valid' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-[#241F5D]">
                    {result.status === 'valid' ? 'Valid SSP Certificate' : 'Certificate Revoked'}
                  </h2>
                  <p className="text-xs font-mono text-[#71717A] mt-0.5 break-all">
                    {result.certificate.certificateNumber}
                  </p>
                </div>
              </div>
              {result.status === 'valid' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void downloadCertificatePdf(result.certificate!)}
                >
                  <Download className="w-4 h-4" />
                  Download PDF
                </Button>
              )}
            </div>

            {result.status === 'revoked' && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-sm text-amber-900">
                <p className="font-semibold">Revocation Reason</p>
                <p className="mt-0.5">
                  {result.certificate.revokeReason || 'Revoked by SSP Administration.'}
                </p>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-[#FAF8F5] border border-[#E7E5EC] text-sm">
              <div>
                <p className="text-xs text-[#71717A]">Recipient</p>
                <p className="font-semibold text-[#18181B] mt-0.5">
                  {result.certificate.recipientName}
                </p>
                {result.certificate.recipientStudentId && (
                  <p className="text-xs font-mono text-[#71717A] mt-0.5">
                    {result.certificate.recipientStudentId}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-[#71717A]">Certificate Type</p>
                <p className="font-semibold text-[#18181B] capitalize mt-0.5">
                  {result.certificate.type === 'custom' && result.certificate.customTitle
                    ? result.certificate.customTitle
                    : result.certificate.type}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#71717A]">Event &amp; Organizer</p>
                <p className="font-semibold text-[#18181B] mt-0.5">
                  {result.certificate.eventTitle}
                </p>
                <p className="text-xs text-[#52525B]">{result.certificate.clubName || 'SSP Campus'}</p>
              </div>
              <div>
                <p className="text-xs text-[#71717A]">Event Date &amp; Issue Date</p>
                <p className="font-medium text-[#18181B] tabular-nums mt-0.5">
                  Event: {formatISTDate(result.certificate.eventDate)}
                </p>
                <p className="text-xs text-[#52525B] tabular-nums">
                  Issued: {formatISTDate(result.certificate.issuedAt)}
                </p>
              </div>
            </div>
          </Panel>
        )}
      </div>
    </PublicLayout>
  );
}
