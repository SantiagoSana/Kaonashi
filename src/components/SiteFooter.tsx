import React from 'react';
import { Link } from 'wouter';
import { useApp } from '../context/AppContext';
import { MapPin, MessageCircle, Instagram, Clock } from 'lucide-react';

export const SiteFooter: React.FC = () => {
  const { t, activeBranch } = useApp();
  const maps = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';
  return (
    <footer className="mt-10 border-t border-[rgb(var(--primary))]/10 bg-[rgb(var(--surface))]/60">
      <div className="h-1.5 noren-edge opacity-70" />
      <div className="max-w-5xl mx-auto px-4 py-10 grid gap-8 sm:grid-cols-3 text-xs text-[rgb(var(--muted))]">
        <div className="space-y-2">
          <p className="font-display text-lg text-[rgb(var(--text))] tracking-widest">KAONASHI <span className="text-[rgb(var(--primary))] text-sm">カオナシ</span></p>
          <p>{t('nav.tagline')}</p>
          <p className="leading-relaxed">{t('footer.tagline')}</p>
        </div>
        <div className="space-y-2">
          <a href={maps} target="_blank" rel="noopener noreferrer" className="flex gap-2 hover:text-[rgb(var(--primary))]"><MapPin size={14} className="shrink-0" /> {activeBranch.address}</a>
          <a href={maps} target="_blank" rel="noopener noreferrer" className="flex gap-2 hover:text-[rgb(var(--primary))]"><Clock size={14} className="shrink-0" /> {t('home.rhythmCta')}</a>
          <a href={`https://wa.me/${activeBranch.whatsapp || '573193978815'}`} target="_blank" rel="noopener noreferrer" className="flex gap-2 hover:text-[rgb(var(--primary))]"><MessageCircle size={14} className="shrink-0" /> {activeBranch.phone || '319 397 8815'}</a>
          <a href={`https://instagram.com/${activeBranch.instagram || 'kaonashi_co'}`} target="_blank" rel="noopener noreferrer" className="flex gap-2 hover:text-[rgb(var(--primary))]"><Instagram size={14} className="shrink-0" /> @{activeBranch.instagram || 'kaonashi_co'}</a>
        </div>
        <div className="space-y-2">
          <Link href="/menu" className="block hover:text-[rgb(var(--primary))]">{t('nav.menu')}</Link>
          <Link href="/reservations" className="block hover:text-[rgb(var(--primary))]">{t('nav.reserve')}</Link>
          <Link href="/rewards" className="block hover:text-[rgb(var(--primary))]">{t('nav.rewards')}</Link>
          <Link href="/tiempos-humanos" className="block hover:text-[rgb(var(--primary))]">{t('order.policyLink')}</Link>
          <Link href="/legal/privacy" className="block hover:text-[rgb(var(--primary))]">{t('auth.privacy')}</Link>
          <Link href="/legal/terms" className="block hover:text-[rgb(var(--primary))]">{t('auth.terms')}</Link>
        </div>
      </div>
    </footer>
  );
};
