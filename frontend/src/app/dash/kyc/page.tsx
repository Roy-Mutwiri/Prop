'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check } from 'lucide-react';
import { Wordmark } from '@/components/brand/wordmark';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { kycApi, ApiError } from '@/lib/api';

const DOCS = [
  { type: 'ID_FRONT', label: 'Government ID (front)' },
  { type: 'ID_BACK', label: 'Government ID (back)' },
  { type: 'SELFIE', label: 'Selfie / liveness' },
  { type: 'PROOF_OF_ADDRESS', label: 'Proof of address (< 3 months)' },
];

export default function KycPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['kyc'], queryFn: kycApi.status });
  const [legalName, setLegalName] = React.useState('');
  const [dob, setDob] = React.useState('');
  const [docs, setDocs] = React.useState<string[]>(['ID_FRONT', 'SELFIE', 'PROOF_OF_ADDRESS']);

  React.useEffect(() => {
    if (status.data?.legalName) setLegalName(status.data.legalName);
  }, [status.data?.legalName]);

  const submit = useMutation({
    mutationFn: () => kycApi.submit({ legalName, dateOfBirth: dob || undefined, documents: docs }),
    onSuccess: () => {
      toast({ title: 'KYC submitted for review', tone: 'success' });
      qc.invalidateQueries({ queryKey: ['kyc'] });
    },
    onError: (e) => toast({ title: 'Submission failed', description: e instanceof ApiError ? e.message : 'Try again.', tone: 'error' }),
  });

  const s = status.data?.status ?? 'NONE';

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <Link href="/"><Wordmark /></Link>
          <Link href="/dash/payouts"><Button variant="ghost" size="sm"><ArrowLeft size={15} /> Payouts</Button></Link>
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-2xl font-semibold text-text">Identity verification</h1>
          <Badge tone={s === 'APPROVED' ? 'up' : s === 'REJECTED' ? 'down' : s === 'PENDING' ? 'warn' : 'neutral'}>{s.toLowerCase()}</Badge>
        </div>

        {s === 'APPROVED' ? (
          <Card><CardBody className="flex items-center gap-2 text-[13px] text-ok"><Check size={16} /> Your identity is verified — you can request payouts.</CardBody></Card>
        ) : (
          <Card>
            <CardBody className="space-y-4">
              <p className="text-[13px] text-text-dim">
                KYC is required before your first payout. Demo: we record your declaration and document types — no
                files are uploaded. The name must match your payout destination.
              </p>
              <Field label="Legal name" htmlFor="legalName"><Input id="legalName" value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="As on your ID" /></Field>
              <Field label="Date of birth" htmlFor="dob"><Input id="dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} /></Field>
              <div>
                <div className="mb-2 text-[11px] uppercase tracking-wide text-text-faint">Documents</div>
                <div className="space-y-1.5">
                  {DOCS.map((d) => (
                    <label key={d.type} className="flex items-center gap-2 text-[13px] text-text-dim">
                      <input type="checkbox" checked={docs.includes(d.type)} onChange={(e) => setDocs((v) => (e.target.checked ? [...v, d.type] : v.filter((x) => x !== d.type)))} />
                      {d.label}
                    </label>
                  ))}
                </div>
              </div>
              <Button onClick={() => submit.mutate()} disabled={submit.isPending || legalName.length < 2 || docs.length === 0}>
                {submit.isPending ? 'Submitting…' : s === 'PENDING' ? 'Resubmit for review' : 'Submit for review'}
              </Button>
            </CardBody>
          </Card>
        )}
      </main>
    </div>
  );
}
