import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DownloadCloud,
  Key,
  ShieldCheck,
  CheckCircle2,
  FileText,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { Alert } from '../components/common/Alert';
import { Input } from '../components/common/Input';
import { HashDisplay } from '../components/common/HashDisplay';
import { DownloadTicketResponse } from '../types/document';
import * as shareApi from '../services/api/share';
import { checkPresignedEndpoint } from '../services/api/files';
import { calculateFileSha256Incremental, compareHashes } from '../utils/crypto';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { useLocalHistory } from '../hooks/useLocalHistory';

export const SharedDocuments: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [tokenInput, setTokenInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [ticket, setTicket] = useState<DownloadTicketResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  // Verification stage
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationConfirmed, setVerificationConfirmed] = useState(false);
  const [integrityMatch, setIntegrityMatch] = useState<boolean | null>(null);
  const [downloadedHash, setDownloadedHash] = useState<string | null>(null);

  const { user } = useAuth();
  const { showToast } = useToast();
  const { addRecord } = useLocalHistory();

  // Pre-fill token if in URL query parameter (?token=...)
  useEffect(() => {
    const queryToken = searchParams.get('token');
    if (queryToken) {
      setTokenInput(queryToken);
      handleFetchTicket(queryToken);
    }
  }, [searchParams]);

  const handleFetchTicket = async (tokenToUse?: string) => {
    const targetToken = (tokenToUse || tokenInput).trim();
    if (!targetToken) {
      setError('Please enter a 64-character share token.');
      return;
    }

    if (targetToken.length !== 64) {
      setError('Invalid token length. DocVault share tokens are exactly 64 hexadecimal characters.');
      return;
    }

    setIsLoading(true);
    setError(null);
    setDownloadError(null);
    setTicket(null);
    setVerificationConfirmed(false);
    setIntegrityMatch(null);
    setDownloadedHash(null);

    try {
      // Real call: GET /download/:token with Bearer token
      const res = await shareApi.getDownloadTicket(targetToken);
      setTicket(res);
      showToast('success', 'Token Verified', 'Download ticket retrieved.');
    } catch (err: any) {
      const msg = err.message || 'Share token invalid, expired, or unauthorized.';
      setError(msg);
      showToast('error', 'Access Denied', msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRealDownloadAndVerify = async () => {
    if (!ticket) return;
    setIsVerifying(true);
    setDownloadError(null);

    try {
      // 1. Pre-flight check: verify storage endpoint accessibility
      const endpointCheck = checkPresignedEndpoint(ticket.download_url);
      if (endpointCheck.unreachable) {
        setDownloadError(
          `Storage service is currently unreachable from this network (${endpointCheck.hostname}). Please contact your system administrator to configure the public storage endpoint.\n\nTarget URL: ${ticket.download_url}`
        );
        showToast('error', 'Storage Unreachable', 'Object storage cannot be contacted.');
        return;
      }

      // 2. Fetch binary blob from presigned URL
      const blob = await shareApi.downloadFileFromPresignedUrl(ticket.download_url);

      // 3. Compute client-side SHA-256
      const file = new File([blob], `document-${tokenInput.slice(0, 8)}`);
      const computed = await calculateFileSha256Incremental(file);
      setDownloadedHash(computed);

      const isMatch = compareHashes(ticket.sha256_hash, computed);
      setIntegrityMatch(isMatch);

      // 4. Record verification via PATCH /download/:token/verify
      await shareApi.verifyIntegrity(tokenInput, isMatch);

      if (isMatch) {
        // Trigger browser file download save
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objectUrl;
        a.download = `docvault-${tokenInput.slice(0, 8)}.bin`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(objectUrl);

        setVerificationConfirmed(true);
        showToast('success', 'Integrity Confirmed', 'Document verified and downloaded successfully.');

        // Record download in local browser history
        addRecord({
          type: 'download',
          filename: `Document #${tokenInput.slice(0, 8)}`,
          details: `Downloaded and cryptographically verified.`,
          hash: ticket.sha256_hash,
          token: tokenInput,
        });
      } else {
        showToast('error', 'Integrity Mismatch', 'The downloaded document checksum does not match.');
      }
    } catch (err: any) {
      setDownloadError(err.message || 'Download and verification failed.');
      showToast('error', 'Download Failed', err.message);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-200">
      {/* Header Banner */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <DownloadCloud className="w-5 h-5 text-emerald-600" />
          <span>Access Shared Document</span>
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Redeem your share token to verify document integrity and download securely.
        </p>
      </div>

      {/* Token Input Card */}
      <Card
        title="Redeem Share Token"
        subtitle="Enter the 64-character token provided by the document sender"
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <Input
              label="Share Token"
              placeholder="Enter your 64-character token"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              error={error || undefined}
              leftIcon={<Key className="w-4 h-4" />}
              className="font-mono text-xs"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono px-1">
              <span>{tokenInput.trim().length} / 64 characters</span>
              <span>Recipient: {user?.email}</span>
            </div>
          </div>

          <Button
            variant="primary"
            onClick={() => handleFetchTicket()}
            isLoading={isLoading}
            className="w-full"
            icon={<ArrowRight className="w-4 h-4" />}
          >
            Access Document
          </Button>
        </div>
      </Card>

      {/* Ticket Result & Download Workflow */}
      {ticket && (
        <Card
          title="Document Available for Download"
          subtitle="Your recipient authorization has been confirmed"
          badge={<Badge variant="success">Authorized</Badge>}
        >
          <div className="space-y-5">
            {downloadError && (
              <Alert variant="danger" className="whitespace-pre-line">
                {downloadError}
              </Alert>
            )}

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-sm text-slate-900">
                    Document #{tokenInput.slice(0, 12)}...
                  </div>
                  <div className="text-xs text-slate-500 font-mono flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Valid for: {ticket.expires_in}</span>
                  </div>
                </div>
              </div>
              <Badge variant="primary">Access Granted</Badge>
            </div>

            <HashDisplay hash={ticket.sha256_hash} label="Expected Checksum (SHA-256)" />

            {downloadedHash && (
              <div className="space-y-1">
                <HashDisplay hash={downloadedHash} label="Downloaded Checksum" />
                {integrityMatch !== null && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold pt-1">
                    {integrityMatch ? (
                      <span className="text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Document integrity confirmed. Checksums match.</span>
                      </span>
                    ) : (
                      <span className="text-red-700">
                        Warning: Document checksum differs from declared value!
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {!verificationConfirmed ? (
              <div className="p-4 bg-blue-50/60 rounded-xl border border-blue-200 text-xs text-blue-900 space-y-3">
                <div className="font-bold flex items-center gap-1.5 text-blue-800">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Document Integrity Verification</span>
                </div>
                <p className="leading-relaxed">
                  When you download, the document checksum is calculated in your browser to verify that
                  the file has not been altered or tampered with.
                </p>
                <Button
                  variant="primary"
                  className="w-full"
                  isLoading={isVerifying}
                  onClick={handleRealDownloadAndVerify}
                  icon={<DownloadCloud className="w-4 h-4" />}
                >
                  {isVerifying ? 'Verifying & Downloading...' : 'Download & Verify Document'}
                </Button>
              </div>
            ) : (
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-900 space-y-2 animate-in fade-in duration-200">
                <div className="font-bold flex items-center gap-1.5 text-emerald-800 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Download Complete & Integrity Verified</span>
                </div>
                <p>
                  The file has been saved to your downloads and verified against the sender's cryptographic digest.
                </p>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Explanatory Steps */}
      {!ticket && !isLoading && (
        <Card title="How Document Sharing Works">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs text-slate-600">
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center font-mono">
                  1
                </span>
                <span>Receive Link</span>
              </div>
              <p className="text-slate-500 leading-relaxed">
                Receive a sharing link or token from the document owner.
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center font-mono">
                  2
                </span>
                <span>Enter Token</span>
              </div>
              <p className="text-slate-500 leading-relaxed">
                Enter your unique sharing token in the field above.
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center font-mono">
                  3
                </span>
                <span>Access Document</span>
              </div>
              <p className="text-slate-500 leading-relaxed">
                Your authorization is validated against the document policy.
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center font-mono">
                  4
                </span>
                <span>Download Securely</span>
              </div>
              <p className="text-slate-500 leading-relaxed">
                Download your verified file directly to your device.
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};
