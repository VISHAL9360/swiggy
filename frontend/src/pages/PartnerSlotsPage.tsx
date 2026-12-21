import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Play, Plus, Save, Square, Timer } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatRs, formatTimeIST } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  Input,
  LoadingState,
  StatusPill,
  useToast,
} from '../components/ui';

interface PartnerSlotsData {
  restaurant: { id: string; name: string };
  slots: Array<{
    id: string;
    slot_date: string;
    break_label: string;
    target_handover_at: string;
    kitchen_limit: number;
    transport_limit: number;
    pickup_limit: number;
    time_limit: number;
    safety_limit: number;
    capacity: number;
    limiting_label?: string;
    held_count: number;
    confirmed_count: number;
    status: string;
  }>;
  menu_items: Array<{
    id: string;
    name: string;
    description: string;
    price: number;
    category: string;
    is_veg: boolean;
    p50_prep_minutes: number;
    p90_prep_minutes: number;
    p90_travel_minutes: number;
    staging_minutes: number;
    margin_minutes: number;
    prep_samples: number[];
    prep_sample_count?: number;
    telemetry_missing?: boolean;
    image_url?: string | null;
    is_available: boolean;
  }>;
}

export function PartnerSlotsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [runningItemId, setRunningItemId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [manualPrepMin, setManualPrepMin] = useState<Record<string, string>>({});

  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('75');
  const [newP50, setNewP50] = useState('4');
  const [newP90, setNewP90] = useState('6');
  const [newVeg, setNewVeg] = useState(true);

  const { data, isLoading } = useQuery({
    queryKey: ['partner-console', ''],
    queryFn: () => apiFetch<PartnerSlotsData>('/api/v1/partner/console'),
  });

  useEffect(() => {
    if (!runningItemId) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [runningItemId]);

  const updateLimitsMutation = useMutation({
    mutationFn: (payload: {
      slotId: string;
      kitchen_limit: number;
      transport_limit: number;
      pickup_limit: number;
      time_limit: number;
      safety_limit: number;
      status: string;
    }) =>
      apiFetch(`/api/v1/partner/slots/${payload.slotId}/limits`, {
        method: 'PUT',
        body: JSON.stringify({
          kitchen_limit: payload.kitchen_limit,
          transport_limit: payload.transport_limit,
          pickup_limit: payload.pickup_limit,
          time_limit: payload.time_limit,
          safety_limit: payload.safety_limit,
          status: payload.status,
        }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      showToast({
        title: 'Slot capacity limits updated',
        description: 'Effective capacity = min(Kitchen, Transport, Pickup, Time, Safety).',
        tone: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['partner-console'] });
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Failed to update slot limits.'),
  });

  const createSkuMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/partner/menu', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          description: 'Added via Partner Slot & SKU Manager.',
          price: Number(newPrice),
          category: 'Quick-Pick',
          is_veg: newVeg,
          p50_prep_minutes: Number(newP50),
          p90_prep_minutes: Number(newP90),
          p90_travel_minutes: 5,
          staging_minutes: 2,
          margin_minutes: 2,
          is_available: true,
        }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      showToast({ title: `Added SKU "${newName}"`, tone: 'success' });
      setNewName('');
      queryClient.invalidateQueries({ queryKey: ['partner-console'] });
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Could not add SKU (price must be ≤ Rs.100).'),
  });

  const toggleSkuMutation = useMutation({
    mutationFn: (item: PartnerSlotsData['menu_items'][0]) =>
      apiFetch(`/api/v1/partner/menu/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...item,
          is_available: !item.is_available,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['partner-console'] });
    },
  });

  const logPrepMutation = useMutation({
    mutationFn: ({ itemId, minutes }: { itemId: string; minutes: number }) =>
      apiFetch<{ p50_prep_minutes: number; p90_prep_minutes: number }>(
        `/api/v1/partner/menu/${itemId}/prep-log`,
        {
          method: 'POST',
          body: JSON.stringify({ observed_minutes: minutes }),
        },
      ),
    onSuccess: (res) => {
      setErrorMsg(null);
      showToast({
        title: 'Stopwatch prep time logged',
        description: `Updated P50=${res.p50_prep_minutes}m, P90=${res.p90_prep_minutes}m.`,
        tone: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['partner-console'] });
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Failed to log prep time.'),
  });

  const uploadImageMutation = useMutation({
    mutationFn: async ({ itemId, file }: { itemId: string; file: File }) => {
      const form = new FormData();
      form.append('file', file);
      const token = localStorage.getItem('breakbite_token');
      const res = await fetch(`/api/v1/partner/menu/${itemId}/image`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: form,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.detail || 'Image upload failed.');
      }
      return (await res.json()) as { image_url: string; storage_mode: string };
    },
    onSuccess: (res) => {
      showToast({
        title: 'Menu image updated',
        description: `Storage mode: ${res.storage_mode}`,
        tone: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['partner-console'] });
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Failed to upload image.'),
  });

  if (isLoading || !data) return <LoadingState label="Loading slots & menu SKUs..." />;

  const handleStopStopwatch = (itemId: string) => {
    const mins = Math.max(1.0, Number((elapsedSec / 60).toFixed(2)));
    setRunningItemId(null);
    setElapsedSec(0);
    logPrepMutation.mutate({ itemId, minutes: mins });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[26px] sm:text-[30px] font-extrabold text-swiggy-navy">
              Slot &amp; Capacity Manager · {data.restaurant.name}
            </h1>
            <Badge tone="yellow">SIMULATED TELEMETRY</Badge>
          </div>
          <p className="text-[13px] text-swiggy-text-secondary">
            Manage ≤₹100 SKUs, 5-factor Auto-Slot caps, and stopwatch P50/P90 prep samples (min 5 samples unlocks Quick-Pick).
          </p>
        </div>
        <Link to="/partner/ack">
          <Button variant="secondary" size="sm">
            ← Back to Partner ACK Console
          </Button>
        </Link>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-card border border-swiggy-red-border bg-swiggy-red-tint px-4 py-3 text-[13px] font-bold text-swiggy-red-dark"
        >
          {errorMsg}
        </div>
      )}

      <Card className="space-y-4">
        <h2 className="text-[18px] font-bold">
          Slot Capacity Guards — min(Kitchen, Transport, Pickup, Time, Safety)
        </h2>
        <div className="space-y-3">
          {data.slots.map((s) => (
            <SlotLimitRow
              key={s.id}
              slot={s}
              saving={updateLimitsMutation.isPending}
              onSave={(vals) => updateLimitsMutation.mutate({ slotId: s.id, ...vals })}
            />
          ))}
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-[18px] font-bold flex items-center gap-2">
          <Timer className="h-5 w-5 text-swiggy-orange" />
          Menu SKUs (≤ Rs.100) &amp; Stopwatch P50/P90 Logger
        </h2>

        <div className="divide-y divide-swiggy-border">
          {data.menu_items.map((item) => {
            const isTiming = runningItemId === item.id;
            return (
              <div
                key={item.id}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[15px] text-swiggy-text-primary">{item.name}</span>
                    <span className="text-[14px] font-bold tabular-nums text-swiggy-text-primary">
                      {formatRs(item.price)}
                    </span>
                    <Badge tone="orange">
                      P50: {item.p50_prep_minutes}m · P90: {item.telemetry_missing ? 'MISSING' : `${item.p90_prep_minutes}m`}
                    </Badge>
                    <Badge tone={item.telemetry_missing || item.prep_samples.length < 5 ? 'yellow' : 'green'}>
                      {item.telemetry_missing
                        ? 'MISSING DATA (Withheld)'
                        : item.prep_samples.length < 5
                        ? `Thin: ${item.prep_samples.length}/5 samples`
                        : `Verified: ${item.prep_samples.length}/5+ samples`}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => toggleSkuMutation.mutate(item)}
                      className="cursor-pointer"
                    >
                      <Badge tone={item.is_available ? 'green' : 'grey'}>
                        {item.is_available ? 'Active' : 'Paused'}
                      </Badge>
                    </button>
                  </div>
                  <div className="text-[12px] text-swiggy-text-secondary tabular-nums">
                    Recent prep samples (min): {item.prep_samples.join(', ') || 'None'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isTiming ? (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => handleStopStopwatch(item.id)}
                    >
                      <Square className="h-3.5 w-3.5" />
                      Stop &amp; Log ({elapsedSec}s)
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setRunningItemId(item.id);
                        setElapsedSec(0);
                      }}
                    >
                      <Play className="h-3.5 w-3.5" />
                      Start Stopwatch
                    </Button>
                  )}

                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      max="45"
                      placeholder="min"
                      aria-label={`Log observed prep minutes for ${item.name}`}
                      value={manualPrepMin[item.id] || ''}
                      onChange={(e) =>
                        setManualPrepMin((p) => ({ ...p, [item.id]: e.target.value }))
                      }
                      className="h-9 w-20 rounded-btn border border-swiggy-border px-2.5 text-[13px] tabular-nums"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const val = Number(manualPrepMin[item.id]);
                        if (val >= 0.5) {
                          logPrepMutation.mutate({ itemId: item.id, minutes: val });
                          setManualPrepMin((p) => ({ ...p, [item.id]: '' }));
                        }
                      }}
                    >
                      Log Sample
                    </Button>
                  </div>

                  <label className="inline-flex h-9 cursor-pointer items-center rounded-btn border border-swiggy-border bg-swiggy-white px-3 text-[12px] font-bold text-swiggy-text-body hover:bg-swiggy-bg-grey">
                    <span>{uploadImageMutation.isPending ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadImageMutation.mutate({ itemId: item.id, file });
                      }}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createSkuMutation.mutate();
          }}
          className="mt-4 rounded-card border border-swiggy-border bg-swiggy-bg-grey p-4 grid gap-3 md:grid-cols-6 items-end"
        >
          <div className="md:col-span-2">
            <Input
              label="New SKU Name"
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Millet Idli Cup"
            />
          </div>
          <Input
            label="Price (≤ Rs.100)"
            type="number"
            required
            min="1"
            max="100"
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
          />
          <Input
            label="P50 Prep (m)"
            type="number"
            required
            min="1"
            max="45"
            value={newP50}
            onChange={(e) => setNewP50(e.target.value)}
          />
          <Input
            label="P90 Prep (m)"
            type="number"
            required
            min="1"
            max="45"
            value={newP90}
            onChange={(e) => setNewP90(e.target.value)}
          />
          <div className="flex items-center justify-between gap-2 pb-1">
            <label className="inline-flex items-center gap-1.5 text-[13px] font-bold">
              <input
                type="checkbox"
                checked={newVeg}
                onChange={(e) => setNewVeg(e.target.checked)}
                className="h-4 w-4 accent-swiggy-orange"
              />
              Veg
            </label>
            <Button type="submit" size="sm" disabled={createSkuMutation.isPending}>
              <Plus className="h-3.5 w-3.5" />
              Add SKU
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

function SlotLimitRow({
  slot,
  saving,
  onSave,
}: {
  slot: PartnerSlotsData['slots'][0];
  saving: boolean;
  onSave: (vals: {
    kitchen_limit: number;
    transport_limit: number;
    pickup_limit: number;
    time_limit: number;
    safety_limit: number;
    status: string;
  }) => void;
}) {
  const [kitchen, setKitchen] = useState(slot.kitchen_limit);
  const [transport, setTransport] = useState(slot.transport_limit);
  const [pickup, setPickup] = useState(slot.pickup_limit);
  const [timeL, setTimeL] = useState(slot.time_limit);
  const [safety, setSafety] = useState(slot.safety_limit);
  const [status, setStatus] = useState(
    slot.status === 'DELAYED' || slot.status === 'AUTO_CLOSED' ? 'OPEN' : slot.status,
  );

  const effective = Math.min(kitchen, transport, pickup, timeL, safety);

  return (
    <div className="rounded-card border border-swiggy-border bg-swiggy-bg-grey p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-[14px] text-swiggy-text-primary">
            {slot.break_label} ({slot.slot_date} · {formatTimeIST(slot.target_handover_at)})
          </span>
          <StatusPill status={slot.status} />
          <span className="text-[12px] text-swiggy-text-secondary tabular-nums">
            Effective Cap: <strong className="text-swiggy-orange">{effective}</strong> (bottleneck: <strong>{slot.limiting_label || 'computed on save'}</strong>) · Used:{' '}
            <strong>{slot.held_count + slot.confirmed_count}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-9 rounded-btn border border-swiggy-border bg-swiggy-white px-2.5 text-[12px] font-bold"
          >
            <option value="OPEN">OPEN</option>
            <option value="CLOSING">CLOSING</option>
            <option value="CLOSED">CLOSED</option>
          </select>
          <Button
            size="sm"
            disabled={saving}
            onClick={() =>
              onSave({
                kitchen_limit: kitchen,
                transport_limit: transport,
                pickup_limit: pickup,
                time_limit: timeL,
                safety_limit: safety,
                status,
              })
            }
          >
            <Save className="h-3.5 w-3.5" />
            Save
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2 text-[12px]">
        {[
          { label: 'Kitchen', val: kitchen, set: setKitchen },
          { label: 'Transport', val: transport, set: setTransport },
          { label: 'Pickup Bay', val: pickup, set: setPickup },
          { label: 'Time', val: timeL, set: setTimeL },
          { label: 'Safety', val: safety, set: setSafety },
        ].map((g) => (
          <label key={g.label} className="block">
            <span className="text-[11px] font-semibold text-swiggy-text-secondary">{g.label}</span>
            <input
              type="number"
              min="0"
              max="50"
              value={g.val}
              onChange={(e) => g.set(Number(e.target.value))}
              className="mt-0.5 h-9 w-full rounded-btn border border-swiggy-border bg-swiggy-white px-2.5 text-[13px] font-bold tabular-nums"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
