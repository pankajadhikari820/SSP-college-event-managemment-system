import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff } from 'lucide-react';
import { Button, Input } from './ui/primitives';

export function QrScanner({
  onScan,
  disabled = false,
}: {
  onScan: (payload: string) => void;
  disabled?: boolean;
}) {
  const scannerDomId = useId().replace(/:/g, '');
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const instanceRef = useRef<Html5Qrcode | null>(null);

  const stopCamera = async () => {
    if (instanceRef.current) {
      try {
        if (instanceRef.current.isScanning) {
          await instanceRef.current.stop();
        }
        instanceRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      instanceRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    try {
      const scanner = new Html5Qrcode(scannerDomId);
      instanceRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void stopCamera();
          onScan(decodedText);
        },
        () => undefined,
      );
      setScanning(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Camera permission was denied or no camera was detected.';
      setCameraError(
        `${msg}. You can grant camera permission in browser settings or enter the rotating QR code below.`,
      );
      setScanning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E7E5EC] bg-[#F7F5FC] p-4 sm:p-5">
        <div
          id={scannerDomId}
          className="w-full max-w-[280px] sm:max-w-xs mx-auto rounded-xl overflow-hidden bg-[#18181B]/5 [&_video]:w-full [&_video]:h-auto [&_video]:max-w-full"
        />
        {!scanning ? (
          <div className="text-center py-4 space-y-3">
            <p className="text-sm text-[#52525B]">
              Scan the 30-second rotating QR displayed by the event or practice organizer.
            </p>
            <Button onClick={() => void startCamera()} disabled={disabled}>
              <Camera className="w-4 h-4 shrink-0" />
              Open Camera Scanner
            </Button>
          </div>
        ) : (
          <div className="text-center pt-3">
            <Button variant="outline" size="sm" onClick={() => void stopCamera()}>
              <CameraOff className="w-4 h-4 shrink-0" />
              Stop Camera
            </Button>
          </div>
        )}
        {cameraError && (
          <p className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 break-words">
            {cameraError}
          </p>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (manualCode.trim()) {
            onScan(manualCode.trim());
          }
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <Input
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          placeholder="Fallback: paste QR payload (SSPQR:...)"
          disabled={disabled}
          className="font-mono"
        />
        <Button type="submit" variant="outline" disabled={disabled || !manualCode.trim()}>
          Submit Token
        </Button>
      </form>
    </div>
  );
}
