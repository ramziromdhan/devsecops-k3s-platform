import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  FileText,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Share2,
  Copy,
  Check,
  RotateCcw,
} from 'lucide-react';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { Alert } from '../components/common/Alert';
import { Input } from '../components/common/Input';
import { HashDisplay } from '../components/common/HashDisplay';
import { StepIndicator, Step } from '../components/workflow/StepIndicator';
import { calculateFileSha256Incremental } from '../utils/crypto';
import { formatBytes } from '../utils/formatters';
import { ALLOWED_MIME_TYPES, MAX_FILE_SIZE_BYTES, getMimeTypeLabel } from '../utils/mime';
import * as filesApi from '../services/api/files';
import * as shareApi from '../services/api/share';
import { useLocalHistory } from '../hooks/useLocalHistory';
import { useToast } from '../hooks/useToast';
import { ShareResult } from '../types/document';

const WORKFLOW_STEPS: Step[] = [
  { id: 1, label: 'Select File', description: 'Choose document' },
  { id: 2, label: 'Validation', description: 'Integrity check' },
  { id: 3, label: 'Upload & Finalize', description: 'Secure transfer' },
  { id: 4, label: 'Share Link', description: 'Recipient policy' },
];

export const UploadWorkflow: React.FC = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  // Stage 2: Hashing state
  const [isHashing, setIsHashing] = useState(false);
  const [hashingProgress, setHashingProgress] = useState(0);
  const [computedHash, setComputedHash] = useState<string | null>(null);

  // Stage 3: Upload & Complete state
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [fileId, setFileId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Stage 4: Sharing form state
  const [recipientEmail, setRecipientEmail] = useState('');
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [maxDownloads, setMaxDownloads] = useState(5);
  const [isSharing, setIsSharing] = useState(false);
  const [shareResult, setShareResult] = useState<ShareResult | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const { addRecord } = useLocalHistory();
  const { showToast } = useToast();
  const navigate = useNavigate();

  // Step 1: File selection & client-side validation
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileError(null);

    // Validate MIME type against backend allowed types
    if (!ALLOWED_MIME_TYPES.includes(file.type as any)) {
      setFileError(
        `Invalid format: "${file.type || 'unknown'}". Allowed: PDF, PNG, JPEG, TXT, CSV.`
      );
      return;
    }

    // Validate size limit (500 MB)
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFileError(`File exceeds 500 MB limit (${formatBytes(file.size)}).`);
      return;
    }

    setSelectedFile(file);
    setCurrentStep(2);
  };

  // Step 2: Compute SHA-256 incrementally in browser using js-sha256 in 2MB chunks
  const handleStartHashing = async () => {
    if (!selectedFile) return;
    setIsHashing(true);
    setFileError(null);
    setHashingProgress(0);

    try {
      const hash = await calculateFileSha256Incremental(selectedFile, (progress) => {
        setHashingProgress(progress);
      });
      setComputedHash(hash);
      setCurrentStep(3);
      showToast('success', 'Document Verified', 'Integrity digest computed successfully.');
    } catch (err: any) {
      setFileError('Failed to verify document: ' + (err.message || 'Unknown error'));
    } finally {
      setIsHashing(false);
    }
  };

  // Step 3: Real initiate (POST /files/initiate), presigned PUT transfer, and complete (POST /files/:id/complete)
  const handleStartUpload = async () => {
    if (!selectedFile || !computedHash) return;
    setIsUploading(true);
    setUploadError(null);
    setUploadProgress(0);

    try {
      // 1. POST /files/initiate with bearer auth and JSON payload
      const initiate = await filesApi.initiateUpload({
        original_name: selectedFile.name,
        size_bytes: selectedFile.size,
        mime_type: selectedFile.type,
        sha256_hash: computedHash,
      });
      setFileId(initiate.file_id);

      // 2. Check if the presigned URL hostname is accessible from this browser
      const check = filesApi.checkPresignedEndpoint(initiate.presigned_url);
      if (check.unreachable) {
        setUploadError(
          `Storage service is currently unreachable from this network (${check.hostname}). Please contact your system administrator to configure the public storage endpoint.\n\nTarget URL: ${initiate.presigned_url}`
        );
        showToast('error', 'Storage Unreachable', 'Backend generated internal storage URL.');
        return;
      }

      // 3. Direct PUT transfer to object storage via presigned URL with progress
      await filesApi.uploadToPresignedUrl(initiate.presigned_url, selectedFile, (p) => {
        setUploadProgress(p);
      });

      // 4. POST /files/:id/complete with bearer auth (no body)
      const complete = await filesApi.completeUpload(initiate.file_id);

      // Record in local browser session log
      addRecord({
        type: 'upload',
        filename: selectedFile.name,
        details: `Uploaded (${formatBytes(selectedFile.size)}) with verified integrity. Status: ${complete.status}.`,
        hash: complete.sha256,
      });

      setCurrentStep(4);
      showToast('success', 'Upload Complete', 'Your document is sealed and ready for sharing.');
    } catch (err: any) {
      setUploadError(err.message || 'Upload transfer failed.');
      showToast('error', 'Upload Failed', err.message || 'Failed to complete upload.');
    } finally {
      setIsUploading(false);
    }
  };

  // Step 4: Configure sharing link (POST /share)
  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileId) return;

    if (!recipientEmail || !recipientEmail.includes('@')) {
      showToast('error', 'Validation Error', 'A valid recipient email is required.');
      return;
    }

    setIsSharing(true);
    try {
      const res = await shareApi.createShareLink({
        file_id: fileId,
        recipient_email: recipientEmail,
        expires_in_hours: expiresInHours,
        max_downloads: maxDownloads,
      });

      const resultObj: ShareResult = {
        shareId: res.share_id,
        token: res.token,
        recipientEmail: res.recipient_email,
        expiresAt: res.expires_at,
        maxDownloads: res.max_downloads,
      };

      setShareResult(resultObj);

      addRecord({
        type: 'share',
        filename: selectedFile?.name || 'Document',
        details: `Shared with ${res.recipient_email}. Expiration: ${expiresInHours}h, Max downloads: ${res.max_downloads}.`,
        token: res.token,
      });

      showToast('success', 'Link Generated', 'Share token created for recipient.');
    } catch (err: any) {
      showToast('error', 'Share Failed', err.message || 'Failed to generate link.');
    } finally {
      setIsSharing(false);
    }
  };

  const copyTokenToClipboard = () => {
    if (!shareResult) return;
    navigator.clipboard.writeText(shareResult.token);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
    showToast('info', 'Copied to Clipboard', 'Share token copied.');
  };

  const handleReset = () => {
    setSelectedFile(null);
    setComputedHash(null);
    setFileId(null);
    setUploadProgress(0);
    setShareResult(null);
    setCurrentStep(1);
    setFileError(null);
    setUploadError(null);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-200">
      {/* Header and Step Tracker */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-blue-600" />
            <span>Secure Document Upload</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Upload your file securely, verify document integrity, and configure authorized recipient access.
          </p>
        </div>

        <StepIndicator steps={WORKFLOW_STEPS} currentStep={currentStep} />
      </div>

      {/* STAGE 1: File Selection */}
      {currentStep === 1 && (
        <Card title="1. Select Document" subtitle="Supported formats: PDF, PNG, JPEG, Text, CSV (Max 500 MB)">
          {fileError && <Alert variant="danger" className="mb-4">{fileError}</Alert>}

          <div className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl p-8 sm:p-12 text-center bg-slate-50/50 hover:bg-blue-50/30 transition-all cursor-pointer relative group">
            <input
              type="file"
              onChange={handleFileChange}
              accept=".pdf,.png,.jpg,.jpeg,.txt,.csv"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 text-slate-400 group-hover:text-blue-600 group-hover:scale-105 transition-all shadow-sm flex items-center justify-center mx-auto mb-4">
              <UploadCloud className="w-7 h-7" />
            </div>
            <h4 className="text-sm font-bold text-slate-900">
              Drag and drop your file here, or <span className="text-blue-600 underline">browse</span>
            </h4>
            <p className="text-xs text-slate-500 mt-1">
              Accepted formats: PDF, PNG, JPEG, Text, CSV • Maximum size: 500 MB
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Badge variant="neutral">PDF</Badge>
              <Badge variant="neutral">PNG</Badge>
              <Badge variant="neutral">JPEG</Badge>
              <Badge variant="neutral">Text</Badge>
              <Badge variant="neutral">CSV</Badge>
            </div>
          </div>
        </Card>
      )}

      {/* STAGE 2: File Info & Integrity Verification */}
      {currentStep === 2 && selectedFile && (
        <Card
          title="2. Document Verification"
          subtitle="Calculating cryptographic digest before upload"
          headerAction={
            <Button variant="ghost" size="sm" onClick={handleReset} icon={<RotateCcw className="w-3.5 h-3.5" />}>
              Choose Different File
            </Button>
          }
        >
          {fileError && <Alert variant="danger" className="mb-4">{fileError}</Alert>}

          <div className="space-y-6">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-sm text-slate-900">{selectedFile.name}</div>
                  <div className="text-xs text-slate-500 font-mono">
                    {formatBytes(selectedFile.size)} • {getMimeTypeLabel(selectedFile.type)}
                  </div>
                </div>
              </div>
              <Badge variant="success">Validated</Badge>
            </div>

            <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2 text-xs text-blue-900">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                <span>Document Integrity Check</span>
              </div>
              <p className="leading-relaxed">
                Before uploading, DocVault checks your file to ensure it can be verified accurately by the server and recipient.
              </p>
            </div>

            {isHashing && (
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>Checking document integrity</span>
                  <span>{hashingProgress}%</span>
                </div>
                <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-blue-600 h-full rounded-full transition-all duration-150"
                    style={{ width: `${hashingProgress}%` }}
                  />
                </div>
              </div>
            )}

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              isLoading={isHashing}
              onClick={handleStartHashing}
              icon={<ShieldCheck className="w-4 h-4" />}
            >
              {isHashing ? `Checking (${hashingProgress}%)...` : 'Verify Document & Continue'}
            </Button>
          </div>
        </Card>
      )}

      {/* STAGE 3: Transfer & Finalize */}
      {currentStep === 3 && selectedFile && computedHash && (
        <Card
          title="3. Secure Transfer & Finalize"
          subtitle="Uploading your document to secure storage and sealing"
        >
          {uploadError && <Alert variant="danger" className="mb-4 whitespace-pre-line">{uploadError}</Alert>}

          <div className="space-y-6">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">Verified Document Checksum</div>
              <HashDisplay hash={computedHash} label="SHA-256 Checksum" />
            </div>

            {isUploading && (
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>Transfer Progress</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-blue-600 h-full rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {!isUploading && !uploadError && (
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-950 text-xs space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Ready for Secure Transfer</span>
                </div>
                <p>
                  Click below to securely transfer your document. The server will confirm the integrity seal upon completion.
                </p>
              </div>
            )}

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              isLoading={isUploading}
              onClick={handleStartUpload}
              icon={<ArrowRight className="w-4 h-4" />}
            >
              {isUploading ? 'Uploading & Sealing...' : 'Upload Document'}
            </Button>
          </div>
        </Card>
      )}

      {/* STAGE 4: Finalized & Share Link Generation */}
      {currentStep === 4 && selectedFile && computedHash && (
        <div className="space-y-6">
          <Card
            title="4. Document Sealed & Verified"
            subtitle="Your file has been uploaded and sealed successfully"
            badge={<Badge variant="success">Integrity Verified</Badge>}
            headerAction={
              <Button variant="outline" size="sm" onClick={handleReset} icon={<RotateCcw className="w-3.5 h-3.5" />}>
                Upload Another File
              </Button>
            }
          >
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-emerald-950 text-sm">
                    {selectedFile.name} is ready for sharing
                  </div>
                  <div className="text-emerald-800">
                    File ID: <span className="font-mono font-semibold">{fileId}</span> • Status:{' '}
                    <span className="font-bold uppercase text-emerald-700">READY</span>
                  </div>
                </div>
              </div>

              <HashDisplay hash={computedHash} label="Confirmed Document Checksum" />
            </div>
          </Card>

          {/* Share Link Generation Form */}
          <Card
            title="Create Secure Sharing Link"
            subtitle="Specify who is authorized to download this document"
          >
            {!shareResult ? (
              <form onSubmit={handleCreateShare} className="space-y-4">
                <Input
                  label="Authorized Recipient Email"
                  type="email"
                  required
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="recipient@partner.org"
                  helperText="Only this authenticated email will be allowed to download the file."
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Link Validity (Hours)"
                    type="number"
                    min={1}
                    max={168}
                    value={expiresInHours}
                    onChange={(e) => setExpiresInHours(parseInt(e.target.value) || 24)}
                    helperText="Default: 24 hours (Max 7 days)"
                  />
                  <Input
                    label="Maximum Download Count"
                    type="number"
                    min={1}
                    max={50}
                    value={maxDownloads}
                    onChange={(e) => setMaxDownloads(parseInt(e.target.value) || 5)}
                    helperText="Default: 5 downloads"
                  />
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    isLoading={isSharing}
                    icon={<Share2 className="w-4 h-4" />}
                  >
                    Generate Share Link
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-4 animate-in fade-in duration-200">
                <Alert variant="success" title="Share Link Created Successfully">
                  Share token generated. Deliver this token to your recipient securely.
                </Alert>

                <div className="p-4 bg-slate-900 rounded-xl border border-slate-800 text-slate-100 space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-semibold uppercase tracking-wider">Share Token</span>
                    <button
                      onClick={copyTokenToClipboard}
                      className="flex items-center gap-1.5 text-blue-400 hover:text-blue-300 font-semibold"
                    >
                      {copiedToken ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Token</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="font-mono text-xs break-all bg-slate-950 p-3 rounded-lg border border-slate-800 text-slate-200 select-all">
                    {shareResult.token}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 pt-1">
                    <div>
                      Authorized Recipient: <span className="text-slate-200 font-medium">{shareResult.recipientEmail}</span>
                    </div>
                    <div>
                      Max Downloads: <span className="text-slate-200 font-medium">{shareResult.maxDownloads}</span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-between items-center pt-2">
                  <Button
                    variant="outline"
                    onClick={() => navigate(`/download?token=${shareResult.token}`)}
                  >
                    Test Download
                  </Button>
                  <Button variant="primary" onClick={handleReset}>
                    Upload Another Document
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};
