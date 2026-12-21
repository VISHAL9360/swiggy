import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarClock, CheckCircle2, MapPin, Plus, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BreakWindow, Campus, Timetable } from '../types';
import {
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Select,
  useToast,
} from '../components/ui';

const DAYS = [
  { value: -1, label: 'All Weekdays (Mon–Fri)' },
  { value: 0, label: 'Monday' },
  { value: 1, label: 'Tuesday' },
  { value: 2, label: 'Wednesday' },
  { value: 3, label: 'Thursday' },
  { value: 4, label: 'Friday' },
  { value: 5, label: 'Saturday' },
];

export function CampusSetupPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const { data: campuses, isLoading: loadingCampuses } = useQuery({
    queryKey: ['campuses'],
    queryFn: () => apiFetch<Campus[]>('/api/v1/campuses'),
  });

  const { data: timetable, isLoading: loadingTimetable } = useQuery({
    queryKey: ['timetable'],
    queryFn: () => apiFetch<Timetable>('/api/v1/timetable'),
  });

  const [campusId, setCampusId] = useState('');
  const [pickupPointId, setPickupPointId] = useState('');
  const [preferredMode, setPreferredMode] = useState('AUTO');
  const [windows, setWindows] = useState<BreakWindow[]>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (timetable) {
      setCampusId(timetable.campus_id);
      setPickupPointId(timetable.preferred_pickup_point_id || '');
      setPreferredMode(timetable.preferred_mode || 'AUTO');
      setWindows(timetable.break_windows || []);
    }
  }, [timetable]);

  const activeCampus = campuses?.find((c) => c.id === campusId) || campuses?.[0];

  useEffect(() => {
    if (activeCampus && !pickupPointId && activeCampus.pickup_points.length > 0) {
      setPickupPointId(activeCampus.pickup_points[0].id);
    }
  }, [activeCampus, pickupPointId]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch<Timetable>('/api/v1/timetable', {
        method: 'PUT',
        body: JSON.stringify({
          campus_id: campusId || activeCampus?.id,
          preferred_pickup_point_id: pickupPointId || null,
          preferred_mode: preferredMode,
          break_windows: windows.map((w) => ({
            day_of_week: Number(w.day_of_week),
            label: w.label,
            start_time: w.start_time,
            end_time: w.end_time,
            early_reserve_open_minutes: Number(w.early_reserve_open_minutes || 180),
            quick_pick_open_minutes: Number(w.quick_pick_open_minutes || 20),
            is_active: w.is_active,
          })),
        }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      const msg = 'Timetable, pickup bay, and break windows saved! Slots generated for today.';
      setSavedMsg(msg);
      showToast({ title: 'Timetable saved', description: msg, tone: 'success' });
      queryClient.invalidateQueries({ queryKey: ['timetable'] });
      queryClient.invalidateQueries({ queryKey: ['next-break'] });
      queryClient.invalidateQueries({ queryKey: ['quick-pick'] });
    },
    onError: (err: any) => {
      setSavedMsg(null);
      setErrorMsg(err?.message || 'Failed to save timetable.');
    },
  });

  if (loadingCampuses || loadingTimetable) {
    return <LoadingState label="Loading campus serviceability and timetable..." />;
  }

  if (!campuses || campuses.length === 0) {
    return (
      <EmptyState
        title="No campuses configured"
        description="Run the seed script or contact admin to register your campus."
      />
    );
  }

  const addWindow = () => {
    setWindows((prev) => [
      ...prev,
      {
        day_of_week: -1,
        label: 'Afternoon Break',
        start_time: '15:30',
        end_time: '15:45',
        early_reserve_open_minutes: 180,
        quick_pick_open_minutes: 20,
        is_active: true,
      },
    ]);
  };

  const updateWindow = (idx: number, patch: Partial<BreakWindow>) => {
    setWindows((prev) => prev.map((w, i) => (i === idx ? { ...w, ...patch } : w)));
  };

  const removeWindow = (idx: number) => {
    setWindows((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold text-swiggy-text-primary">
            Campus &amp; Timetable Setup
          </h1>
          <p className="text-[14px] text-swiggy-text-secondary">
            Pick your campus, preferred handover point, and synchronised 10–20 minute break windows.
          </p>
        </div>
        <Link to="/student/home">
          <Button variant="secondary" size="sm">
            Back to Break Dashboard
          </Button>
        </Link>
      </div>

      {activeCampus && (
        <Card tone="grey" className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-swiggy-orange" />
              <h2 className="text-[18px] font-bold">{activeCampus.name}</h2>
              <span className="text-[13px] text-swiggy-text-secondary">({activeCampus.city})</span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                activeCampus.effective_mode === 'A'
                  ? 'bg-swiggy-green-tint text-swiggy-green-dark'
                  : 'bg-swiggy-yellow-tint text-swiggy-yellow-dark'
              }`}
            >
              {activeCampus.effective_mode_label || `Mode ${activeCampus.effective_mode || 'B'}`}
            </span>
          </div>
          <p className="text-[13px] text-swiggy-text-secondary">
            {activeCampus.effective_mode_reason ||
              'Authorised campus gate staging active for synchronised breaks.'}
          </p>
        </Card>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="space-y-6"
      >
        <Card className="grid gap-4 md:grid-cols-3">
          <Select
            id="campus-select"
            label="Campus"
            value={campusId || activeCampus?.id || ''}
            onChange={(e) => {
              setCampusId(e.target.value);
              const c = campuses.find((x) => x.id === e.target.value);
              setPickupPointId(c?.pickup_points[0]?.id || '');
            }}
          >
            {campuses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </Select>

          <Select
            id="pickup-select"
            label="Preferred Pickup Bay"
            value={pickupPointId}
            onChange={(e) => setPickupPointId(e.target.value)}
          >
            {activeCampus?.pickup_points.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (Mode {p.mode} · {p.walk_minutes}m walk)
              </option>
            ))}
          </Select>

          <Select
            id="mode-pref"
            label="Pickup Fallback Mode"
            value={preferredMode}
            onChange={(e) => setPreferredMode(e.target.value)}
          >
            <option value="AUTO">AUTO (Mode A → B → C → D ladder)</option>
            <option value="GATE_ONLY">Prefer Gate Bay (Mode A)</option>
            <option value="EXTERNAL">External Point (Mode B)</option>
          </Select>
        </Card>

        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-swiggy-orange" />
              <h2 className="text-[18px] font-bold">Weekly Break Windows</h2>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={addWindow}>
              <Plus className="h-4 w-4" />
              Add Break Window
            </Button>
          </div>

          {windows.length === 0 ? (
            <EmptyState
              title="No break windows yet"
              description="Add your 11:15 AM or 1:00 PM break window so BreakClock can filter feasible meals."
              action={
                <Button type="button" size="sm" onClick={addWindow}>
                  Add First Break Window
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {windows.map((w, idx) => (
                <div
                  key={w.id || idx}
                  className="grid gap-3 md:grid-cols-12 items-end rounded-card border border-swiggy-border bg-swiggy-bg-grey p-4"
                >
                  <div className="md:col-span-3">
                    <Input
                      label="Break Name"
                      type="text"
                      required
                      value={w.label}
                      onChange={(e) => updateWindow(idx, { label: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-3">
                    <Select
                      label="Schedule Day"
                      value={w.day_of_week}
                      onChange={(e) => updateWindow(idx, { day_of_week: Number(e.target.value) })}
                    >
                      {DAYS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      label="Start (HH:MM)"
                      type="time"
                      required
                      value={w.start_time}
                      onChange={(e) => updateWindow(idx, { start_time: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      label="End (HH:MM)"
                      type="time"
                      required
                      value={w.end_time}
                      onChange={(e) => updateWindow(idx, { end_time: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-between gap-2 pb-2">
                    <label className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-swiggy-text-primary">
                      <input
                        type="checkbox"
                        checked={w.is_active}
                        onChange={(e) => updateWindow(idx, { is_active: e.target.checked })}
                        className="h-4 w-4 accent-swiggy-orange"
                      />
                      Active
                    </label>
                    <button
                      type="button"
                      onClick={() => removeWindow(idx)}
                      aria-label={`Delete ${w.label}`}
                      className="rounded-btn p-2 text-swiggy-red hover:bg-swiggy-red-tint"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {savedMsg && (
          <div className="flex flex-wrap items-center gap-2 rounded-card border border-swiggy-green-border bg-swiggy-green-tint px-4 py-3 text-[13px] font-bold text-swiggy-green-dark">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{savedMsg}</span>
            <Link to="/student/menu" className="ml-auto underline">
              Open Quick-Pick Menu →
            </Link>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-card border border-swiggy-red-border bg-swiggy-red-tint px-4 py-3 text-[13px] font-semibold text-swiggy-red-dark"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end">
          <Button type="submit" disabled={saveMutation.isPending}>
            <Save className="h-4 w-4" />
            {saveMutation.isPending ? 'Saving...' : 'Save Timetable & Sync Slots'}
          </Button>
        </div>
      </form>
    </div>
  );
}
