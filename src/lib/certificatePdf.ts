import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { formatISTDate } from '../shared/ist';
import type { CertificateRecord, PublicCertificateView } from '../shared/types';

export async function downloadCertificatePdf(
  cert: CertificateRecord | PublicCertificateView,
): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();

  // Crisp off-white parchment canvas
  doc.setFillColor(250, 250, 249);
  doc.rect(0, 0, width, height, 'F');

  // Outer Deep Indigo frame & Inner Gold hairline
  doc.setDrawColor(49, 46, 129);
  doc.setLineWidth(6);
  doc.rect(24, 24, width - 48, height - 48);

  doc.setDrawColor(212, 160, 23);
  doc.setLineWidth(1.5);
  doc.rect(34, 34, width - 68, height - 68);

  // Vector SSP Shield Emblem at top center
  const cx = width / 2;
  doc.setFillColor(49, 46, 129);
  doc.setDrawColor(212, 160, 23);
  doc.setLineWidth(1.5);
  doc.roundedRect(cx - 24, 54, 48, 52, 6, 6, 'FD');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('SSP', cx, 85, { align: 'center' });

  // Header
  doc.setTextColor(49, 46, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('SSP SMART CAMPUS PORTAL', cx, 132, { align: 'center' });

  const certHeading =
    cert.type === 'custom' && cert.customTitle
      ? cert.customTitle.toUpperCase()
      : `CERTIFICATE OF ${cert.type.toUpperCase()}`;
  doc.setFontSize(28);
  doc.text(certHeading, cx, 174, { align: 'center' });

  doc.setDrawColor(212, 160, 23);
  doc.setLineWidth(1.5);
  doc.line(cx - 120, 190, cx + 120, 190);

  // Body
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(14);
  doc.text('This certificate is proudly presented to', cx, 230, { align: 'center' });

  doc.setTextColor(49, 46, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(30);
  doc.text(cert.recipientName, cx, 272, { align: 'center' });

  if (cert.recipientStudentId) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('courier', 'normal');
    doc.setFontSize(11);
    doc.text(`Student ID: ${cert.recipientStudentId}`, cx, 294, { align: 'center' });
  }

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(14);
  const clubText = cert.clubName ? ` organized by ${cert.clubName}` : '';
  const summaryLines = doc.splitTextToSize(
    `for verified ${cert.type} in "${cert.eventTitle}"${clubText}, held on ${formatISTDate(cert.eventDate)}.`,
    width - 180,
  );
  doc.text(summaryLines, cx, 332, { align: 'center' });

  // Signatory block (bottom-left)
  doc.setDrawColor(49, 46, 129);
  doc.setLineWidth(1);
  doc.line(80, height - 115, 280, height - 115);
  doc.setTextColor(49, 46, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(cert.signatoryName, 180, height - 96, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(cert.signatoryTitle, 180, height - 80, { align: 'center' });

  // Certificate ID & Date (bottom-center)
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(49, 46, 129);
  doc.text(`Certificate ID: ${cert.certificateNumber}`, cx, height - 96, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Issued: ${cert.issuedAt ? formatISTDate(cert.issuedAt) : 'Verified'}`,
    cx,
    height - 80,
    { align: 'center' },
  );

  // Verification QR (bottom-right)
  const verifyUrl = `${window.location.origin}/verify/${encodeURIComponent(cert.certificateNumber)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 180,
    margin: 1,
    color: { dark: '#312E81', light: '#FAFAFA' },
  });
  doc.addImage(qrDataUrl, 'PNG', width - 165, height - 155, 86, 86);
  doc.setFontSize(8);
  doc.text('Scan to Verify', width - 122, height - 58, { align: 'center' });

  doc.save(`${cert.certificateNumber}.pdf`);
}
