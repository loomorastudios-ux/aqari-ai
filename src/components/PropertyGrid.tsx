import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { CurrencyCode, PropertyListing, User } from '../types';
import { getUserExtraPiecesBalance, isUserPlanExpiredLocked, normalizePlanKey } from '../../lib/plans';
import { BENCHMARK_SOURCE_DATE } from '../../lib/marketBenchmarks';
import { formatPrice } from '../utils/formatters';
import { FadeInCard } from './ui/motion-primitives';
import {
  Building,
  MapPin,
  Sparkles,
  ShieldCheck,
  Maximize2,
  Bed,
  Bath,
  ArrowRight,
  Crown,
  Lock,
} from 'lucide-react';

interface PropertyGridProps {
  properties: PropertyListing[];
  currentCurrency: CurrencyCode;
  selectedCity: string;
  user: User | null;
  onAnalyze: (property: PropertyListing) => void;
  onOpenPricing: () => void;
  onOpenDemo?: (slug: string) => void;
  onEnterpriseShowcaseLock?: () => void;
  isPlanExpiredLocked?: boolean;
}

const ENTERPRISE_CAPABILITY_PILLS = [
  'Enterprise AI Due Diligence',
  'Enterprise AI Market Intelligence',
  'Institutional Portfolio Optimization',
  'Custom Risk Models',
  'White Label Platform',
  'Custom API + Audit Trail',
];

export const getPropertyDemoSlug = (p: PropertyListing): string => {
  if (p.id === 'prop-mct-ent-06') return 'muscat-enterprise-villa';
  if (p.id === 'prop-nyc-01') return 'tribeca';
  if (p.id === 'prop-dxb-02') return 'dubai-marina';
  if (p.id === 'prop-mct-03') return 'muscat-wave';
  if (p.id === 'prop-lon-05') return 'london-mayfair';
  if (p.id === 'prop-ruh-04') return 'riyadh-singapore-portfolio';
  const c = p.city?.toLowerCase() || '';
  if (c.includes('muscat')) return 'muscat-wave';
  if (c.includes('dubai')) return 'dubai-marina';
  if (c.includes('york')) return 'tribeca';
  if (c.includes('london')) return 'london-mayfair';
  if (c.includes('riyadh')) return 'riyadh-singapore-portfolio';
  return 'cross-border-portfolio';
};

export const PropertyGrid: React.FC<PropertyGridProps> = ({
  properties,
  currentCurrency,
  selectedCity,
  user,
  onAnalyze,
  onOpenPricing,
  onOpenDemo,
  onEnterpriseShowcaseLock,
  isPlanExpiredLocked,
}) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const filtered =
    selectedCity === 'All'
      ? properties
      : properties.filter((p) => p.city.toLowerCase() === selectedCity.toLowerCase());

  const rawServerLeft = user
    ? user.analysesLeft ?? user.freeAnalysesLeft ?? user.freeAnalyses
    : undefined;
  const isCreditsLoaded = typeof rawServerLeft === 'number';
  const analysesRemaining = isCreditsLoaded ? rawServerLeft : 0;
  const extraPieces = getUserExtraPiecesBalance(user);
  const isExpiredLocked = isPlanExpiredLocked ?? isUserPlanExpiredLocked(user);

  const isActiveEnterprise = Boolean(
    user &&
      normalizePlanKey(user.plan) === 'institutional' &&
      user.subscriptionStatus !== 'expired' &&
      !user.locked
  );

  return (
    <section id="properties" className="py-16 px-4 lg:px-8 max-w-7xl mx-auto relative z-10">
      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4AF37] mb-2">
            <Building className="w-4 h-4 text-[#D4AF37]" />
            <span>High-Conviction Sovereign Assets</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Institutional Prime Listings
          </h2>
          <p className="text-zinc-400 text-sm mt-1 max-w-xl">
            Illustrative benchmark listings [Demo] • Source: DARZONIQ Case Studies • Updated {BENCHMARK_SOURCE_DATE}.
          </p>
        </div>

        {/* Plan / Piece Balance counter banner */}
        {user && isExpiredLocked ? (
          <div className="flex items-center gap-3 px-4 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-mono">
            <Lock className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="text-rose-200 font-bold">Plan expired - Renew to continue</span>
            <button
              onClick={onOpenPricing}
              className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-black font-bold hover:brightness-110 cursor-pointer"
            >
              Upgrade
            </button>
          </div>
        ) : user && (user.plan === 'free' || extraPieces > 0) && (
          <div className="flex flex-wrap items-center gap-2.5 px-4 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs">
            {user.plan === 'free' && (
              <>
                <span className="text-zinc-400">Balance:</span>
                <span
                  className={`font-mono font-bold ${
                    !isCreditsLoaded || analysesRemaining > 0 ? 'text-[#D4AF37]' : 'text-rose-400'
                  }`}
                >
                  {isCreditsLoaded ? `${analysesRemaining}/3 Pieces left` : 'Loading...'}
                </span>
              </>
            )}
            {extraPieces > 0 && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono font-bold">
                +{extraPieces} Extra Pieces
              </span>
            )}
            {user.plan === 'free' && isCreditsLoaded && analysesRemaining <= 0 && extraPieces <= 0 && (
              <button
                onClick={onOpenPricing}
                className="text-xs text-amber-400 underline font-semibold hover:text-amber-300 ml-1 cursor-pointer"
              >
                Upgrade Plan
              </button>
            )}
          </div>
        )}
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((property, idx) => {
          const priceSqM =
            typeof property.pricePerSqMUSD === 'number' && property.pricePerSqMUSD > 0
              ? property.pricePerSqMUSD
              : Math.round(property.basePriceUSD / property.areaSqM);
          const hasImageFailed = Boolean(failedImages[property.id]);
          const isShowcaseCard = Boolean(property.isEnterpriseShowcase);

          return (
            <FadeInCard
              key={property.id}
              delay={(idx % 3) * 0.05}
              className={`glass-panel group relative flex flex-col justify-between overflow-hidden transition-all duration-300 hover:-translate-y-2 hover:shadow-[0_20px_50px_rgba(212,175,55,0.15)] ${
                isShowcaseCard ? 'border-[#D4AF37]/50 bg-gradient-to-b from-[#D4AF37]/[0.05] to-black' : ''
              }`}
            >
              {/* Image & Badges */}
              <div className="relative h-56 w-full overflow-hidden rounded-t-[27px] bg-gradient-to-br from-zinc-900 via-black to-[#D4AF37]/20">
                {!hasImageFailed && property.imageUrl ? (
                  <img
                    src={property.imageUrl}
                    alt={property.title}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({
                        ...prev,
                        [property.id]: true,
                      }))
                    }
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-black to-[#D4AF37]/25 flex items-center justify-center">
                    <Crown className="w-10 h-10 text-[#D4AF37]/40" />
                  </div>
                )}

                {/* Gradient vignette */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />

                {/* Top Tags */}
                <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 pr-16">
                  <span className="px-2.5 py-1 rounded-lg bg-black/75 backdrop-blur-md border border-white/10 text-[10px] font-mono font-bold text-white uppercase tracking-wider">
                    {property.city}
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-black/75 backdrop-blur-md border border-amber-500/40 text-[10px] font-mono font-bold text-amber-300 uppercase">
                    [Demo]
                  </span>
                  {property.featuredTag && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-black text-[10px] font-mono font-extrabold uppercase tracking-wider shadow-sm">
                      {property.featuredTag}
                    </span>
                  )}
                </div>

                {/* Rating badge */}
                <div className="absolute top-3 right-3 px-2 py-1 rounded-lg bg-black/75 backdrop-blur-md border border-white/10 text-[11px] font-mono text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-400" />
                  <span>{property.tenantRiskScore}</span>
                </div>

                {/* Converted Price Tag Overlay */}
                <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between">
                  <div>
                    <div className="text-[10px] font-mono text-zinc-300 uppercase tracking-wider">
                      Acquisition Price [Demo]
                    </div>
                    <div className="text-2xl font-bold font-mono text-[#D4AF37] tracking-tight drop-shadow-md tabular-nums">
                      {formatPrice(property.basePriceUSD, currentCurrency)}
                    </div>
                  </div>
                  <div className="text-right transition-opacity duration-300 opacity-90 group-hover:opacity-100">
                    <div className="text-[10px] font-mono text-zinc-400">Est. Monthly Rent</div>
                    <div className="text-sm font-semibold font-mono text-emerald-400 tabular-nums">
                      {formatPrice(property.baseRentMonthlyUSD, currentCurrency)}/mo
                    </div>
                  </div>
                </div>
              </div>

              {/* Property Details */}
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-base font-bold text-white group-hover:text-[#D4AF37] transition leading-snug">
                    {property.title}
                  </h3>

                  <div className="flex items-center gap-1 text-xs text-zinc-400 mt-1 mb-4">
                    <MapPin className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <span className="truncate">{property.location}</span>
                  </div>

                  {/* Key Metrics Grid */}
                  <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06] mb-4 text-center">
                    <div>
                      <div className="text-[10px] font-mono text-zinc-400 uppercase">Gross Yield</div>
                      <div className="text-sm font-bold font-mono text-[#D4AF37]">
                        {property.grossYield.toFixed(1)}%
                      </div>
                    </div>
                    <div className="border-x border-white/[0.06]">
                      <div className="text-[10px] font-mono text-zinc-400 uppercase">Net Cap Rate</div>
                      <div className="text-sm font-bold font-mono text-[#D4AF37] tabular-nums">
                        {property.capRate.toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono text-zinc-400 uppercase">Price / m²</div>
                      <div className="text-xs font-semibold font-mono text-zinc-200 mt-0.5">
                        {formatPrice(priceSqM, currentCurrency)}
                      </div>
                    </div>
                  </div>

                  {/* Property Specs */}
                  <div className="flex items-center justify-between text-xs text-zinc-400 border-b border-white/[0.06] pb-3 mb-3">
                    <div className="flex items-center gap-1">
                      <Bed className="w-3.5 h-3.5 text-zinc-500" />
                      <span>{property.bedrooms} Beds</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Bath className="w-3.5 h-3.5 text-zinc-500" />
                      <span>{property.bathrooms} Baths</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Maximize2 className="w-3.5 h-3.5 text-zinc-500" />
                      <span>{property.areaSqM} m²</span>
                    </div>
                  </div>

                  {/* Tax Advantage + Legal Note */}
                  <div className="text-[11px] font-mono text-zinc-300 space-y-1 mb-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Tax:</span>
                      <span className="text-cyan-400 truncate max-w-[200px]">{property.taxAdvantage}</span>
                    </div>
                    <div className="text-[9px] text-zinc-500 flex items-center justify-between">
                      <span>Source: Local Registry ({BENCHMARK_SOURCE_DATE})</span>
                      <span>Not legal/tax advice</span>
                    </div>
                  </div>
                </div>

                {/* ANALYZE Action Button */}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.99 }}
                  transition={{ duration: 0.15 }}
                  onClick={() => {
                    if (isExpiredLocked) {
                      onOpenPricing();
                      return;
                    }
                    if (onOpenDemo) {
                      onOpenDemo(getPropertyDemoSlug(property));
                    } else {
                      onAnalyze(property);
                    }
                  }}
                  className="w-full py-3 px-4 rounded-xl text-xs font-bold font-mono tracking-wider transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer shadow-md min-h-[44px] bg-white/[0.06] hover:bg-[#D4AF37] hover:text-black text-white border border-white/10 hover:border-[#D4AF37] group"
                >
                  {isExpiredLocked ? (
                    <>
                      <Lock className="w-3.5 h-3.5 text-rose-400" />
                      <span>Plan expired - Renew to continue</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] group-hover:text-black transition" />
                      <span>ANALYZE PROPERTY</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </motion.button>
              </div>
            </FadeInCard>
          );
        })}
      </div>

      {/* Enterprise Institutional Capabilities Bar */}
      <div className="mt-8 pt-6 border-t border-white/[0.08] flex flex-col items-center gap-3">
        <div className="text-[10px] font-mono uppercase tracking-widest text-[#D4AF37] flex items-center gap-1.5">
          <Crown className="w-3.5 h-3.5" />
          <span>ENTERPRISE CONTRACT CAPABILITIES SHOWCASE</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {ENTERPRISE_CAPABILITY_PILLS.map((label) => (
            <span
              key={label}
              className="px-3.5 py-1.5 rounded-lg bg-black border border-[#D4AF37]/35 text-[11px] font-mono text-zinc-200 shadow-sm select-none"
            >
              {label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
};

