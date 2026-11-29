'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AlertCircle, RefreshCw, Copy, Check } from 'lucide-react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    console.error('[AppError]', error);
    // Automatically report the error & digest to /api/client-error
    if (typeof window !== 'undefined') {
      fetch('/api/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error_type: 'frontend_error',
          message: error.message || 'Server Components render error',
          stack_trace: `${error.stack || ''}\nDigest: ${error.digest || 'none'}`,
          route: window.location.pathname || 'app',
          method: 'CLIENT',
          severity: 'high',
          context: {
            digest: error.digest,
            url: window.location.href,
          },
        }),
      }).catch(() => {});
    }
  }, [error]);

  const handleCopyDigest = async () => {
    if (!error?.digest) return;
    try {
      await navigator.clipboard.writeText(error.digest);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-card p-8 rounded-2xl border shadow-sm text-center space-y-4">
        <div className="w-14 h-14 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-foreground">Something went wrong</h2>
        <p className="text-sm text-muted-foreground">
          {error?.message || 'An error occurred while loading this page.'}
        </p>
        {error?.digest && (
          <div className="flex items-center justify-center gap-2">
            <p className="text-xs font-mono bg-muted p-2 rounded text-muted-foreground break-all select-all">
              Digest: {error.digest}
            </p>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={handleCopyDigest}
              title="Copy Digest"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </Button>
          </div>
        )}
        <div className="pt-2 flex justify-center gap-3">
          <Button onClick={() => reset()} className="gap-2">
            <RefreshCw className="w-4 h-4" />
            Try Again
          </Button>
          <Button variant="outline" onClick={() => { if (typeof window !== 'undefined') window.location.href = '/dashboard'; }}>
            Go to Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
