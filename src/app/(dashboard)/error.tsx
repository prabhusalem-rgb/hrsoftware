'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AlertCircle, RefreshCw, Copy, Check } from 'lucide-react';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    console.error('[DashboardError]', error);
    // Automatically report the error & digest to /api/client-error
    if (typeof window !== 'undefined') {
      fetch('/api/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error_type: 'frontend_error',
          message: error.message || 'Server Components render error',
          stack_trace: `${error.stack || ''}\nDigest: ${error.digest || 'none'}`,
          route: window.location.pathname || 'dashboard',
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
    <div className="flex flex-col items-center justify-center min-h-[50vh] text-center p-6 bg-card border rounded-2xl shadow-sm">
      <div className="w-16 h-16 bg-red-100 text-red-600 rounded-2xl flex items-center justify-center mb-4 shadow-inner">
        <AlertCircle className="w-8 h-8" />
      </div>
      <h2 className="text-2xl font-bold tracking-tight mb-2">Error Loading Dashboard Page</h2>
      <p className="text-muted-foreground text-sm max-w-md mb-2">
        {error?.message || 'An error occurred while loading this section.'}
      </p>
      {error?.digest ? (
        <div className="flex items-center gap-2 mb-6">
          <p className="text-xs font-mono bg-muted px-3 py-1.5 rounded-lg text-muted-foreground select-all">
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
      ) : null}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button onClick={() => reset()} className="gap-2">
          <RefreshCw className="w-4 h-4" />
          Try Again
        </Button>
        <Button variant="outline" onClick={() => { if (typeof window !== 'undefined') window.location.reload(); }}>
          Reload Page
        </Button>
        <Button variant="outline" onClick={() => { if (typeof window !== 'undefined') window.location.href = '/dashboard'; }}>
          Return to Dashboard Home
        </Button>
      </div>
    </div>
  );
}
