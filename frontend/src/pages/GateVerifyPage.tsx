import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  KeyRound,
  PackageCheck,
  QrCode,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatRs, formatTimeIST } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Select,
  StatusPill,
  useToast,
} from '../components/ui';

interface GateQueueData {
  pickup_points: Array<{ id: string; name: string; code: string; mode: string; instructions: string }>;
  active_orders: Array<{
    id: string;
    order_number: string;
    student_name: string;
    restaurant_name: string;
    pickup_point_name: string;
    operating_mode: string;
    status: string;
    total_amount: number;
    target_handover_at: string | null;
    has_active_token: boolean;
    active_token_expires_in: number;
    items: Array<{ name: string; quantity: number }>;
  }>;
  recent_orders: Array<{
    id: string;
    order_number: string;
    student_name: string;
    status: string;
    handover_at: string | null;
    break_time_recovered_minutes: number;
    failure_reason: string | null;
  }>;
}

interface VerifyResponse {
  verified: boolean;
  order_id: string;
  order_number: string;
  student_name: string;
  pickup_point_name: string;
  handover_at: string;
  break_time_recovered_minutes: number;
  status: string;
}

export function GateVerifyPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [otpInput, setOtpInput] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [failingOrderId, setFailingOrderId] = useState<string | null>(null);
  const [failReason, setFailReason] = useState('Student did not arrive within break handover window');

  const scannerRef = useRef<Html5Qrcode | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['gate-queue'],
    queryFn: () => apiFetch<GateQueueData>('/api/v1/gate/queue'),
    refetchInterval: 6000,
  });

  const verifyMutation = useMutation({
    mutationFn: (payload: { otp_code?: string; qr_payload?: string }) =>
      apiFetch<VerifyResponse>('/api/v1/gate/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: async (res) => {
      setVerifyError(null);
      setVerifyResult(res);
      setOtpInput('');
      setQrInput('');
      showToast({
        title: `Collected: ${res.order_number}`,
        description: `${res.student_name} (+${res.break_time_recovered_minutes}m recovered)`,
        tone: 'success',
      });
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['gate-queue'] });
    },
    onError: (err: any) => {
      setVerifyResult(null);
      setVerifyError(err?.message || 'Verification failed.');
    },
  });

  const stageMutation = useMutation({
    mutationFn: (orderId: string) =>
      apiFetch(`/api/v1/gate/orders/${orderId}/stage`, { method: 'POST' }),
    onSuccess: () => {
      showToast({ title: 'Order staged at campus rack', tone: 'success' });
      refetch();
    },
  });

  const failMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/gate/fail', {
        method: 'POST',
        body: JSON.stringify({
          order_id: failingOrderId,
          reason: failReason,
          trigger_refund: true,
        }),
      }),
    onSuccess: () => {
      showToast({ title: 'Handover failed & refund triggered', tone: 'warning' });
      setFailingOrderId(null);
      refetch();
    },
  });

  const stopCamera = async () => {
    try {
      if (scannerRef.current) {
        await scannerRef.current.stop();
        scannerRef.current.clear();
        scannerRef.current = null;
      }
    } catch {
      // ignore cleanup errors
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError(null);
    setCameraActive(true);
    try {
      const scanner = new Html5Qrcode('gate-qr-reader');
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          verifyMutation.mutate({ qr_payload: decodedText });
          stopCamera();
        },
        () => {},
      );
    } catch (err: any) {
      setCameraActive(false);
      setCameraError(
        err?.message ||
          'Camera unavailable in this browser. Use 6-digit OTP or paste QR payload below.',
      );
    }
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  if (isLoading || !data) return <LoadingState label="Loading gate staging queue..." />;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[28px] sm:text-[32px] font-extrabold text-swiggy-navy">
            Gate Handover Verification
          </h1>
          <Badge tone="yellow">SIMULATED SCANNER</Badge>
        </div>
        <p className="text-[13.5px] text-swiggy-text-secondary">
          Prototype-only single-use QR/OTP verifier. Mode A campus pickup requires written campus approval; Mode B is default.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card tone="grey" className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-bold flex items-center gap-2">
              <QrCode className="h-5 w-5 text-swiggy-orange" />
              QR Scanner
            </h2>
            {!cameraActive ? (
              <Button size="sm" onClick={startCamera}>
                <Camera className="h-3.5 w-3.5" />
                Start Camera
              </Button>
            ) : (
              <Button size="sm" variant="danger" onClick={stopCamera}>
                Stop Camera
              </Button>
            )}
          </div>

          <div
            id="gate-qr-reader"
            className="w-full min-h-[160px] rounded-card border border-dashed border-swiggy-orange bg-swiggy-white flex items-center justify-center overflow-hidden text-[12px] text-swiggy-text-secondary"
          >
            {!cameraActive && 'Camera preview appears here when started'}
          </div>

          {cameraError && (
            <div className="rounded-btn bg-swiggy-yellow-tint border border-swiggy-yellow-border p-3 text-[12px] text-swiggy-yellow-dark font-medium">
              {cameraError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (qrInput.trim()) verifyMutation.mutate({ qr_payload: qrInput.trim() });
            }}
            className="space-y-2"
          >
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Input
                  id="qr-paste"
                  label="Or Paste Signed QR JSON Payload"
                  type="text"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder='{"payload":{...},"sig":"..."}'
                  className="font-mono text-[12px]"
                />
              </div>
              <Button type="submit" variant="secondary" disabled={verifyMutation.isPending}>
                Verify QR
              </Button>
            </div>
          </form>
        </Card>

        <Card className="lg:col-span-7 space-y-4">
          <h2 className="text-[18px] font-bold flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-swiggy-orange" />
            Manual 6-Digit OTP Handover
          </h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (otpInput.trim()) verifyMutation.mutate({ otp_code: otpInput.trim() });
            }}
            className="flex flex-col sm:flex-row gap-3 items-end"
          >
            <div className="flex-1 w-full">
              <Input
                label="6-Digit Handover OTP"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value)}
                placeholder="482910"
                className="text-[18px] font-mono tracking-[0.25em]"
              />
            </div>
            <Button type="submit" disabled={verifyMutation.isPending}>
              {verifyMutation.isPending ? 'Verifying...' : 'Verify & Mark Collected'}
            </Button>
          </form>

          {verifyResult && (
            <div className="rounded-card border border-swiggy-green-border bg-swiggy-green-tint p-4 space-y-1">
              <div className="flex items-center gap-2 text-[14px] font-bold text-swiggy-green-dark">
                <CheckCircle2 className="h-5 w-5" />
                Verified Handover: {verifyResult.order_number}
              </div>
              <p className="text-[13px] text-swiggy-green-dark">
                Student: <strong>{verifyResult.student_name}</strong> · Bay:{' '}
                <strong>{verifyResult.pickup_point_name}</strong> · Handover at{' '}
                {formatTimeIST(verifyResult.handover_at)} ·{' '}
                <strong>{verifyResult.break_time_recovered_minutes}m recovered</strong>
              </p>
            </div>
          )}

          {verifyError && (
            <div
              role="alert"
              className="rounded-card border border-swiggy-red-border bg-swiggy-red-tint p-3.5 text-[13px] font-bold text-swiggy-red-dark flex items-center gap-2"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {verifyError}
            </div>
          )}

          <div className="pt-2 border-t border-swiggy-border">
            <div className="text-[11px] font-bold uppercase tracking-wider text-swiggy-text-secondary mb-2">
              Campus Staging Bays
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {data.pickup_points.map((pp) => (
                <Card key={pp.id} tone="grey" padding="sm">
                  <div className="text-[13px] font-bold text-swiggy-text-primary">{pp.name}</div>
                  <div className="text-[11px] text-swiggy-text-secondary mt-0.5">
                    Mode {pp.mode} · {pp.code}
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <Card className="space-y-4">
        <h2 className="text-[18px] font-bold flex items-center gap-2">
          <PackageCheck className="h-5 w-5 text-swiggy-orange" />
          Incoming &amp; Staged Wave Orders ({data.active_orders.length})
        </h2>

        {data.active_orders.length === 0 ? (
          <EmptyState
            title="No orders queued at gate"
            description="Orders placed by students and marked ready by partners will show here."
          />
        ) : (
          <div className="divide-y divide-swiggy-border">
            {data.active_orders.map((o) => (
              <div
                key={o.id}
                className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[15px] text-swiggy-text-primary">
                      {o.order_number}
                    </span>
                    <StatusPill status={o.status} />
                    <span className="text-[13px] font-bold text-swiggy-text-primary">
                      {o.student_name}
                    </span>
                    <span className="text-[12px] text-swiggy-text-secondary">
                      @ {o.pickup_point_name}
                    </span>
                  </div>
                  <div className="text-[12px] text-swiggy-text-secondary">
                    {o.restaurant_name} · {o.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')} ·{' '}
                    <strong className="text-swiggy-text-primary tabular-nums">
                      {formatRs(o.total_amount)}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {o.status !== 'STAGED' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => stageMutation.mutate(o.id)}
                    >
                      Stage at Rack
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setFailingOrderId(o.id)}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Report Failed Handover
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {failingOrderId && (
          <div className="rounded-card border border-swiggy-red-border bg-swiggy-red-tint p-4 space-y-3">
            <div className="text-[14px] font-bold text-swiggy-red-dark">
              Failed-Handover Handling &amp; Refund Trigger
            </div>
            <div className="grid gap-3 sm:grid-cols-3 items-end">
              <div className="sm:col-span-2">
                <Select
                  label="Failure Reason"
                  value={failReason}
                  onChange={(e) => setFailReason(e.target.value)}
                >
                  <option value="Student did not arrive within break handover window">
                    Student No-Show within break window
                  </option>
                  <option value="Item damaged or incorrect at staging check">
                    Damaged / Wrong Item at staging check
                  </option>
                  <option value="Campus gate access restricted mid-delivery">
                    Gate access restricted mid-delivery
                  </option>
                </Select>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  disabled={failMutation.isPending}
                  onClick={() => failMutation.mutate()}
                >
                  Fail &amp; Refund
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setFailingOrderId(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-[16px] font-bold text-swiggy-text-primary">
          Recent Handover &amp; Refund Log
        </h2>
        <div className="divide-y divide-swiggy-border text-[13px]">
          {data.recent_orders.map((r) => (
            <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-swiggy-text-primary">{r.order_number}</span>
                <StatusPill status={r.status} />
                <span>{r.student_name}</span>
              </div>
              <div className="text-swiggy-text-secondary tabular-nums">
                {r.status === 'COLLECTED'
                  ? `Handover ${formatTimeIST(r.handover_at)} · +${r.break_time_recovered_minutes}m recovered`
                  : r.failure_reason || 'Refunded'}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
