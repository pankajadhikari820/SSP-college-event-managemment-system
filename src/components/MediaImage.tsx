import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

const mediaDataUrlCache = new Map<string, string>();

interface MediaImageProps {
  mediaId: string;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export function MediaImage({ mediaId, alt, className = '', loading = 'lazy' }: MediaImageProps) {
  const cached = mediaDataUrlCache.get(mediaId) ?? null;
  const [dataUrl, setDataUrl] = useState<string | null>(cached);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const fromCache = mediaDataUrlCache.get(mediaId);
    if (fromCache) {
      setDataUrl(fromCache);
      setFailed(false);
      return;
    }

    let cancelled = false;
    setDataUrl(null);
    setFailed(false);

    void getDoc(doc(db, 'media', mediaId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setFailed(true);
          return;
        }
        const data = snap.data() as { mimeType?: string; base64Data?: string };
        if (!data.base64Data) {
          setFailed(true);
          return;
        }
        const mimeType = data.mimeType || 'image/webp';
        const url = `data:${mimeType};base64,${data.base64Data}`;
        mediaDataUrlCache.set(mediaId, url);
        setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [mediaId]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 text-xs text-slate-400 ${className}`}
        role="img"
        aria-label={alt}
      >
        Image unavailable
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        className={`bg-slate-100 ${className}`}
        aria-label={`Loading ${alt}`}
      />
    );
  }

  return <img src={dataUrl} alt={alt} loading={loading} className={className} />;
}
