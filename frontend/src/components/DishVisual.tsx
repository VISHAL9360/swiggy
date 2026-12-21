import React from 'react';
import { Coffee, Flame, Leaf, Soup, UtensilsCrossed } from 'lucide-react';

export function DishVisual({
  name,
  imageUrl,
  className = '',
  muted = false,
}: {
  name: string;
  imageUrl?: string | null;
  className?: string;
  muted?: boolean;
}) {
  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={name}
        loading="lazy"
        decoding="async"
        className={`object-cover ${muted ? 'grayscale-[55%] opacity-75' : ''} ${className}`}
      />
    );
  }

  const lower = name.toLowerCase();
  let bg = 'from-[#FFF1E0] via-[#FFE2C2] to-[#FFD2A6]';
  let Icon = UtensilsCrossed;
  let tag = 'CAMPUS SPECIAL';

  if (lower.includes('fries')) {
    bg = 'from-[#FFF4D6] via-[#FFE59E] to-[#FFCF70]';
    Icon = Flame;
    tag = 'NEW ITEM';
  } else if (lower.includes('sundal')) {
    bg = 'from-[#EEF7EE] via-[#D8EEDB] to-[#C0E3C5]';
    Icon = Leaf;
    tag = 'CAMPUS SNACK';
  } else if (lower.includes('rice') || lower.includes('chilli')) {
    bg = 'from-[#FFEFE4] via-[#FFD8BF] to-[#FFC099]';
    Icon = Soup;
    tag = 'FAST BOWL';
  } else if (lower.includes('chettinad') || lower.includes('roast')) {
    bg = 'from-[#F9EBE3] via-[#F2D2C0] to-[#E6B89C]';
    Icon = Flame;
    tag = 'SLOW PREP';
  } else if (lower.includes('coffee')) {
    bg = 'from-[#F5EDE4] via-[#E8D5C1] to-[#D9BC9E]';
    Icon = Coffee;
    tag = 'QUICK SIP';
  }

  return (
    <div
      role="img"
      aria-label={name}
      className={`flex flex-col items-center justify-center bg-gradient-to-br ${bg} text-swiggy-navy p-2 text-center select-none ${
        muted ? 'grayscale-[45%] opacity-80' : ''
      } ${className}`}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/80 shadow-sm text-swiggy-orange mb-1.5">
        <Icon className="h-5 w-5" />
      </div>
      <span className="text-[9px] font-extrabold tracking-wider uppercase text-swiggy-navy/80 leading-tight px-1">
        {tag}
      </span>
    </div>
  );
}
