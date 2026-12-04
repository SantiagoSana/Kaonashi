import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'wouter';
import { useApp } from '../context/AppContext';
import { Price } from '../components/Price';
import { DishArt } from '../components/DishArt';
import { MenuItem } from '../lib/types';
import { Utensils, Calendar, MapPin, Clock, ArrowRight, MessageCircle, Instagram, Truck, Wallet, Users, Sparkles } from 'lucide-react';

// A paper lantern (chōchin): an original decorative shape, no characters.
const Lantern: React.FC<{ label: string; className?: string; delay?: number }> = ({ label, className = '', delay = 0 }) => (
  <div className={`flex flex-col items-center animate-sway ${className}`} style={{ animationDelay: `${delay}s` }} aria-hidden="true">
    <span className="w-px h-10 bg-[rgb(var(--muted))]/40" />
    <span className="w-6 h-1.5 rounded-sm bg-[rgb(var(--secondary))]" />
    <div className="relative w-14 h-20 rounded-[45%] flex items-center justify-center bg-gradient-to-b from-[rgb(var(--accent))] to-[rgb(var(--accent))]/80 shadow-[0_0_40px_rgb(var(--primary)/0.45)]">
      <div className="absolute inset-0 rounded-[45%] bg-[repeating-linear-gradient(0deg,transparent_0_7px,rgb(0_0_0/0.18)_7px_8px)]" />
      <span className="relative font-display text-[rgb(var(--text))] text-lg [writing-mode:vertical-rl] leading-none">{label}</span>
    </div>
    <span className="w-6 h-1.5 rounded-sm bg-[rgb(var(--secondary))]" />
  </div>
);

export const Home: React.FC = () => {
  const { t, locale, activeBranch, activeCoupon } = useApp();
  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const visitRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetch('/api/menu')
      .then((r) => r.json())
      .then((d) => setDishes(d.items || []))
      .catch(() => {})
      .finally(() => setLoading(false));

    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: crypto.randomUUID(), type: 'landing_view', path: '/', campaignId: activeCoupon?.campaignId }),
    }).catch(() => {});
  }, [activeCoupon]);

  // The schedule QR (/?ver=horario) lands straight on the "visit us" section.
  // Waits for the menu so the layout above has settled before scrolling.
  useEffect(() => {
    if (loading || new URLSearchParams(window.location.search).get('ver') !== 'horario') return;
    const id = setTimeout(() => visitRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    return () => clearTimeout(id);
  }, [loading]);

  const name = (d: MenuItem) => d.names[locale] || d.names.es;
  const desc = (d: MenuItem) => d.descriptions[locale] || d.descriptions.es;
  const featured = dishes.find((d) => d.isNew) || dishes.find((d) => d.category === 'ramen');
  const rituals = dishes.filter((d) => d.category === 'sharing').slice(0, 4);
  const mapsUrl = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';
  const wa = `https://wa.me/${activeBranch.whatsapp || '573193978815'}?text=${encodeURIComponent(t('home.whatsappMsg'))}`;
  const ig = `https://instagram.com/${activeBranch.instagram || 'kaonashi_co'}`;

  return (
    <div className="min-h-screen pb-20">
      {/* Hero: the bathhouse at night */}
      <section className="relative overflow-hidden border-b border-[rgb(var(--primary))]/10">
        <div className="absolute inset-0 bg-koshi opacity-70 pointer-events-none" />
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[46rem] h-[30rem] lantern-glow opacity-60 pointer-events-none" />
        <div className="absolute top-0 inset-x-0 h-2 noren-edge opacity-80" />

        <div className="hidden md:flex absolute top-0 left-[8%] gap-10">
          <Lantern label="灯" delay={0} />
          <Lantern label="湯" delay={1.4} className="mt-6" />
        </div>
        <div className="hidden md:flex absolute top-0 right-[8%] gap-10">
          <Lantern label="食" delay={0.8} className="mt-4" />
          <Lantern label="心" delay={2.1} />
        </div>

        <div className="max-w-3xl mx-auto text-center relative z-10 px-4 pt-20 pb-20 md:pt-28 md:pb-24 space-y-6">
          <p className="text-[11px] tracking-[0.35em] uppercase text-[rgb(var(--primary))]">{t('home.heroEyebrow')}</p>
          <p className="font-display text-[rgb(var(--primary))] text-2xl tracking-[0.5em]">カオナシ</p>
          <h1 className="font-display text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight leading-tight">{t('home.heroTitle')}</h1>
          <p className="text-[rgb(var(--muted))] text-base sm:text-lg max-w-xl mx-auto leading-relaxed">{t('home.heroSubhead')}</p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link href="/menu" className="w-full sm:w-auto px-8 py-3.5 bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold text-sm rounded-full shadow-[0_0_30px_rgb(var(--primary)/0.35)] hover:brightness-110 transition flex items-center justify-center gap-2">
              <Utensils size={18} /> {t('home.exploreMenu')}
            </Link>
            <Link href="/reservations" className="w-full sm:w-auto px-8 py-3.5 border border-[rgb(var(--primary))]/40 text-[rgb(var(--text))] font-bold text-sm rounded-full hover:bg-[rgb(var(--primary))]/10 transition flex items-center justify-center gap-2">
              <Calendar size={18} /> {t('home.bookTable')}
            </Link>
          </div>

          <button onClick={() => visitRef.current?.scrollIntoView({ behavior: 'smooth' })} className="inline-flex items-center gap-2 text-xs text-[rgb(var(--muted))] hover:text-[rgb(var(--primary))] transition-colors">
            <Clock size={13} /> {t('home.branchOpen')} · <MapPin size={13} /> {activeBranch.address}
          </button>
        </div>
      </section>

      {/* New in the kitchen */}
      {featured && (
        <section className="max-w-5xl mx-auto px-4 pt-14">
          <div className="card-lacquer rounded-3xl overflow-hidden grid md:grid-cols-2">
            <DishArt dish={featured} size="lg" className="md:h-full rounded-none min-h-[14rem]" />
            <div className="p-7 md:p-10 space-y-4">
              <span className="text-xs uppercase tracking-widest text-[rgb(var(--accent))] font-bold flex items-center gap-1.5">
                <Sparkles size={14} /> {t('home.omakaseExperience')}
              </span>
              <h2 className="font-display text-2xl md:text-3xl font-bold">{name(featured)}</h2>
              <p className="text-sm text-[rgb(var(--muted))] leading-relaxed">{desc(featured)}</p>
              <div className="flex items-center gap-4 pt-2">
                <Price amountMinor={featured.price} className="text-xl font-bold text-[rgb(var(--primary))]" />
                <Link href="/menu" className="px-5 py-2.5 bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-semibold text-xs rounded-full hover:brightness-110 transition">
                  {t('home.newDishCta')}
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Shared rituals */}
      <section className="max-w-5xl mx-auto px-4 pt-16 space-y-6">
        <div className="flex items-end justify-between border-b border-[rgb(var(--primary))]/10 pb-4">
          <div>
            <p className="font-display text-[rgb(var(--primary))] text-sm">共の儀</p>
            <h3 className="font-display text-2xl font-bold">{t('home.todaySpecials')}</h3>
            <p className="text-xs text-[rgb(var(--muted))] mt-1">{t('home.todaySpecialsHint')}</p>
          </div>
          <Link href="/menu" className="text-xs text-[rgb(var(--primary))] hover:underline flex items-center gap-1 shrink-0">
            {t('home.viewDishes')} <ArrowRight size={14} />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-64 bg-[rgb(var(--surface))] rounded-2xl animate-pulse" />)}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            {rituals.map((dish) => (
              <div key={dish.id} className="card-lacquer rounded-2xl p-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="relative">
                    <DishArt dish={dish} size="sm" />
                    {dish.serves && (
                      <span className="absolute top-2 left-2 bg-black/60 border border-[rgb(var(--primary))]/40 text-[rgb(var(--primary))] text-[10px] px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Users size={10} /> {t('menu.serves', { n: dish.serves })}
                      </span>
                    )}
                  </div>
                  <h4 className="font-display text-sm font-bold px-1">{name(dish)}</h4>
                  <p className="text-[11px] text-[rgb(var(--muted))] line-clamp-3 px-1">{desc(dish)}</p>
                </div>
                <div className="pt-3 mt-3 px-1 flex items-center justify-between border-t border-white/5">
                  <Price amountMinor={dish.price} className="text-sm font-semibold" />
                  <Link href="/menu" className="px-3 py-1.5 bg-[rgb(var(--secondary))] hover:bg-[rgb(var(--primary))] hover:text-[rgb(var(--on-primary))] text-xs font-semibold rounded-full transition-colors">
                    {t('menu.customize')}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quality, not speed */}
      <section className="max-w-3xl mx-auto px-4 pt-20 text-center space-y-4">
        <p className="font-display text-[rgb(var(--primary))] tracking-[0.4em]">ゆっくり</p>
        <h3 className="font-display text-2xl font-bold">{t('home.slowTitle')}</h3>
        <p className="text-sm text-[rgb(var(--muted))] leading-relaxed">{t('home.slowBody')}</p>
      </section>

      {/* Visit us: the schedule lives on Google Maps */}
      <section id="visitanos" ref={visitRef} className="max-w-5xl mx-auto px-4 pt-20 scroll-mt-24">
        <div className="card-lacquer rounded-3xl p-7 md:p-10 grid md:grid-cols-2 gap-8 relative overflow-hidden">
          <div className="absolute inset-0 bg-koshi opacity-40 pointer-events-none" />
          <div className="space-y-4 relative">
            <p className="font-display text-[rgb(var(--primary))] text-sm">リズム</p>
            <h3 className="font-display text-2xl font-bold">{t('home.rhythmTitle')}</h3>
            <p className="text-sm text-[rgb(var(--muted))] leading-relaxed">{t('home.rhythmBody')}</p>
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-5 py-3 bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold text-sm rounded-full hover:brightness-110 transition">
              <Clock size={16} /> {t('home.rhythmCta')}
            </a>
          </div>
          <div className="space-y-4 text-sm relative">
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3 group">
              <MapPin size={18} className="text-[rgb(var(--primary))] mt-0.5 shrink-0" />
              <span>
                <span className="block font-semibold group-hover:text-[rgb(var(--primary))] transition-colors">{activeBranch.address}</span>
                <span className="text-xs text-[rgb(var(--muted))]">{t('home.howToArrive')} ↗</span>
              </span>
            </a>
            <a href={wa} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3 group">
              <MessageCircle size={18} className="text-[rgb(var(--jade))] mt-0.5 shrink-0" />
              <span>
                <span className="block font-semibold group-hover:text-[rgb(var(--primary))] transition-colors">{activeBranch.phone || '319 397 8815'}</span>
                <span className="text-xs text-[rgb(var(--muted))]">{t('home.whatsapp')}</span>
              </span>
            </a>
            <a href={ig} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3 group">
              <Instagram size={18} className="text-[rgb(var(--accent))] mt-0.5 shrink-0" />
              <span>
                <span className="block font-semibold group-hover:text-[rgb(var(--primary))] transition-colors">@{activeBranch.instagram || 'kaonashi_co'}</span>
                <span className="text-xs text-[rgb(var(--muted))]">{t('home.instagram')}</span>
              </span>
            </a>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4 mt-4">
          <div className="card-lacquer rounded-2xl p-5 flex gap-3">
            <Truck size={20} className="text-[rgb(var(--primary))] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-display font-bold text-sm">{t('home.deliveryTitle')}</h4>
              <p className="text-xs text-[rgb(var(--muted))] leading-relaxed mt-1">{t('home.deliveryBody')}</p>
            </div>
          </div>
          <div className="card-lacquer rounded-2xl p-5 flex gap-3">
            <Wallet size={20} className="text-[rgb(var(--primary))] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-display font-bold text-sm">{t('home.cardTitle')}</h4>
              <p className="text-xs text-[rgb(var(--muted))] leading-relaxed mt-1">{t('home.cardBody')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Closing, as the printed menu does */}
      <section className="max-w-2xl mx-auto px-4 pt-20 text-center space-y-4">
        <p className="font-display text-xl md:text-2xl leading-relaxed">“{t('home.careQuote')}”</p>
        <p className="text-sm text-[rgb(var(--muted))] leading-relaxed">{t('home.careQuestion')}</p>
        <a href={ig} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-xs text-[rgb(var(--primary))] hover:underline">
          <Instagram size={14} /> @{activeBranch.instagram || 'kaonashi_co'}
        </a>
      </section>
    </div>
  );
};
