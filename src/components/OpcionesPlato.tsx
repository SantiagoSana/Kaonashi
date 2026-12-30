import React from 'react';
import { MessageSquareWarning } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { describeOptions, type SelectedModifier } from '../lib/modifiers';

/** The choices of a dish on the staff screens: one line per group, the choice in bold. */
export const OpcionesPlato: React.FC<{ mods?: SelectedModifier[]; className?: string }> = ({ mods, className = 'text-xs' }) => {
  const { locale } = useApp();
  const opciones = describeOptions(mods, locale);
  if (!opciones.length) return null;
  return (
    <ul className={`mt-1 space-y-0.5 text-[rgb(var(--text))] ${className}`}>
      {opciones.map((o, i) => (
        <li key={i} className="break-words">
          {o.label && <span className="text-[rgb(var(--muted))]">{o.label}: </span>}
          <strong className="font-bold">{o.value}</strong>
        </li>
      ))}
    </ul>
  );
};

/** What the customer asked of the kitchen. Loud on purpose: it may be an allergy. */
export const NotaCliente: React.FC<{ nota?: string; className?: string }> = ({ nota, className = 'text-sm' }) => {
  const { t } = useApp();
  if (!nota) return null;
  return (
    <p className={`rounded-lg bg-amber-300 text-black p-2.5 flex items-start gap-2 whitespace-pre-line break-words ${className}`}>
      <MessageSquareWarning size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-[11px] font-bold uppercase tracking-wider">{t('kds.customerNote')}</span>
        <strong className="font-bold">{nota}</strong>
      </span>
    </p>
  );
};
