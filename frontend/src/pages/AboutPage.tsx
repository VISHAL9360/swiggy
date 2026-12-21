import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, ShieldCheck, Store, Zap } from 'lucide-react';
import { Button, Card } from '../components/ui';

export function AboutPage() {
  return (
    <div className="space-y-8 pb-8">
      <section className="rounded-card-lg bg-swiggy-navy text-white p-7 sm:p-10 space-y-4">
        <h1 className="text-[30px] sm:text-[40px] font-extrabold text-white leading-tight max-w-3xl">
          BreakBite — Smart Break-Time Food Delivery for Campus.
        </h1>
        <p className="text-[15px] text-white/80 max-w-2xl leading-relaxed">
          Short college breaks leave very little room for late deliveries. BreakBite checks kitchen prep
          times, delivery travel time, slot capacity, and pickup readiness before showing a meal for your
          break window.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link to="/">
            <Button>
              Browse Break Menu <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link to="/student/quick-pick">
            <Button variant="ghost" className="!bg-white/10 !text-white !border-white/20">
              Open Quick-Pick
            </Button>
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="space-y-2">
          <Clock className="h-5 w-5 text-swiggy-orange" />
          <h2 className="text-[16px] font-bold text-swiggy-navy">Break-Window Filter</h2>
          <p className="text-[13px] text-swiggy-text-secondary">
            Pick your class break time and see only dishes that can be prepared and handed over on schedule.
          </p>
        </Card>
        <Card className="space-y-2">
          <Zap className="h-5 w-5 text-swiggy-orange" />
          <h2 className="text-[16px] font-bold text-swiggy-navy">Clear Cutoff Times</h2>
          <p className="text-[13px] text-swiggy-text-secondary">
            Every dish displays its latest safe order time based on kitchen prep, travel, and handover buffer.
          </p>
        </Card>
        <Card className="space-y-2">
          <Store className="h-5 w-5 text-swiggy-orange" />
          <h2 className="text-[16px] font-bold text-swiggy-navy">Verified Slot Limits</h2>
          <p className="text-[13px] text-swiggy-text-secondary">
            Each break wave enforces kitchen and pickup capacity so slots never overbook.
          </p>
        </Card>
        <Card className="space-y-2">
          <ShieldCheck className="h-5 w-5 text-swiggy-orange" />
          <h2 className="text-[16px] font-bold text-swiggy-navy">Quick QR &amp; PIN Pickup</h2>
          <p className="text-[13px] text-swiggy-text-secondary">
            Collect your packed meal in seconds at your campus pickup point without waiting in queues.
          </p>
        </Card>
      </section>

      <Card className="space-y-3">
        <h2 className="text-[18px] font-bold text-swiggy-navy">What BreakBite Checks Before Checkout</h2>
        <div className="grid gap-2 sm:grid-cols-2 text-[13.5px] text-swiggy-text-body">
          {[
            'Kitchen preparation time fits inside your remaining break window',
            'Delivery route and pickup buffer leave time to eat comfortably',
            'Break slot still has open capacity before confirming payment',
            'Clear full payable price with zero hidden fees',
          ].map((point) => (
            <div key={point} className="flex items-center gap-2 rounded-btn bg-swiggy-bg-grey px-3 py-2.5">
              <CheckCircle2 className="h-4 w-4 text-swiggy-green shrink-0" />
              <span>{point}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
