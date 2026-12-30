import { useLocation } from 'wouter';
import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Price } from './Price';
import { useCocina, useSitio } from './SitioCliente';
import { esEnso } from '../lib/rutasEnso';
import { MenuItem } from '../lib/types';
import { Sparkles, Send, X, Plus, Check } from 'lucide-react';
import { botonIcono, campo, hoja, opcion, useDialogo } from './linterna';

interface ChatMessage {
  id: string;
  sender: 'user' | 'concierge';
  text: string;
  attachedDishes?: MenuItem[];
  timestamp: string;
}

export const AiConciergeDrawer: React.FC = () => {
  const { locale, t, addToCart } = useApp();
  const { barraPedido } = useSitio();
  // «Ensō» screens: ink pill, and only its icon on phones so it covers less of the page.
  const [ubicacion] = useLocation();
  const enso = esEnso(ubicacion);
  // With the kitchen closed the suggestions stay, without the button to order them.
  const cerrada = useCocina()?.kitchenOpen === false;
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [addedDishIds, setAddedDishIds] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLLIElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [aviso, setAviso] = useState('');
  useDialogo(isOpen, panel, () => setIsOpen(false));

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'concierge',
      text:
        locale === 'ja'
          ? 'いらっしゃいませ。カオナシの台所です。ラーメンの辛さ、分け合う料理、アレルギーのことなど、なんでも聞いてください。'
          : locale === 'en'
          ? 'Welcome to Kaonashi. I can help you choose: a first ramen, what to share as a family, how spicy, or what to avoid if you have an allergy.'
          : 'Bienvenido a Kaonashi 🌙 Te ayudo a elegir: tu primer ramen, qué compartir en familia, cuánto picante o qué evitar si tienes alguna alergia.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const quickChips = [
    t('concierge.quickPairSake'),
    t('concierge.quickGlutenFree'),
    t('concierge.quickOmakase'),
  ];

  useEffect(() => {
    if (isOpen) {
      const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      messagesEndRef.current?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'end' });
    }
  }, [messages, isOpen]);

  const handleSend = async (textToSend?: string) => {
    const text = textToSend || input;
    if (!text.trim() || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/ai/concierge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          language: locale,
        }),
      });

      const data = await res.json();
      if (data.ok) {
        const botMsg: ChatMessage = {
          id: `bot_${Date.now()}`,
          sender: 'concierge',
          text: data.reply,
          attachedDishes: data.attachedDishes,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, botMsg]);
      }
    } catch {
      const fallbackMsg: ChatMessage = {
        id: `bot_${Date.now()}`,
        sender: 'concierge',
        text:
          locale === 'ja'
            ? '通信が途切れました。迷ったら、木霊ラーメンから始めてみてください。'
            : locale === 'en'
            ? 'The connection drifted away for a moment. If in doubt, start with a Kodama ramen.'
            : 'Una brisa interrumpió la conexión. Si dudas, empieza por un ramen Kodama.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, fallbackMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddDish = (dish: MenuItem) => {
    addToCart(dish);
    setAddedDishIds((prev) => new Set(prev).add(dish.id));
    setAviso(t('concierge.added', { dish: dish.names[locale] || dish.names.es }));
    setTimeout(() => {
      setAddedDishIds((prev) => {
        const next = new Set(prev);
        next.delete(dish.id);
        return next;
      });
    }, 2000);
  };

  return (
    <>
      {/* Phones: above the bottom navigation bar, and above the order bar when a screen shows it. */}
      <div
        className={`fixed right-4 lg:right-6 z-40 ${
          barraPedido ? 'bottom-[calc(10rem+env(safe-area-inset-bottom))] lg:bottom-6' : 'bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-6'
        }`}
      >
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label={t('concierge.title')}
          aria-haspopup="dialog"
          className={
            enso
              ? 'carta-viva foco-carta flex items-center justify-center gap-2 size-12 lg:size-auto lg:min-h-12 lg:px-4 rounded-full bg-tinta text-papel font-carta border border-papel/30 shadow-[0_6px_24px_rgba(22,22,22,0.25)] touch-manipulation motion-safe:transition-transform motion-safe:duration-160 motion-safe:active:scale-[0.97] [@media(hover:hover)]:hover:bg-tinta-suave'
              : 'foco-linterna flex items-center gap-2 min-h-toque min-w-toque px-3 rounded-pildora bg-superficie-alta border border-borde text-texto shadow-hoja hover:bg-superficie motion-safe:transition-colors duration-(--duracion-rapida)'
          }
        >
          <Sparkles size={20} aria-hidden="true" />
          {/* Over the order bar on phones it shrinks to its icon, so it covers less of the menu. */}
          <span className={`${enso ? 'font-semibold text-etiqueta hidden lg:inline' : 'font-bold text-nota'} ${barraPedido ? 'hidden lg:inline' : ''}`} aria-hidden="true">
            {t('concierge.title')}
          </span>
        </button>
      </div>

      {isOpen && (
        <div className="fixed inset-0 z-50 bg-fondo/80 backdrop-blur-sm" onClick={() => setIsOpen(false)}>
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="concierge-titulo"
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-y-0 right-0 w-full max-w-md bg-superficie border-l border-divisor flex flex-col shadow-hoja overscroll-contain"
          >
            <div className="p-4 sm:p-5 border-b border-divisor flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 id="concierge-titulo" className="font-titulo font-semibold text-plato">
                  {t('concierge.title')}
                </h2>
                <p className="text-nota">{t('concierge.subtitle')}</p>
              </div>
              <button type="button" onClick={() => setIsOpen(false)} aria-label={t('concierge.close')} className={botonIcono}>
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <ol className="flex-1 overflow-y-auto p-4 space-y-4" aria-live="polite" aria-relevant="additions">
              {messages.map((m) => (
                <li key={m.id} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
                  <span className="sr-only">{m.sender === 'user' ? t('concierge.you') : t('concierge.kitchen')}:</span>
                  <div
                    className={`max-w-[88%] rounded-hoja px-4 py-3 ${
                      m.sender === 'user' ? 'bg-superficie-alta border border-borde rounded-br-campo' : `${hoja} border border-divisor bg-fondo rounded-bl-campo`
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>

                    {m.attachedDishes && m.attachedDishes.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-divisor space-y-2">
                        <p className="text-nota font-bold">{t('concierge.suggested')}</p>
                        <ul className="space-y-2">
                          {m.attachedDishes.map((dish) => {
                            const nombre = dish.names[locale] || dish.names.es;
                            const listo = addedDishIds.has(dish.id);
                            return (
                              <li key={dish.id} className="rounded-campo border border-divisor p-2 pl-3 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-bold truncate">{nombre}</p>
                                  <Price linterna amountMinor={dish.price} className="text-nota font-bold text-acento-texto" />
                                </div>
                                {!cerrada && (
                                  <button type="button" onClick={() => handleAddDish(dish)} aria-label={t('concierge.addNamed', { dish: nombre })} className={botonIcono}>
                                    {listo ? <Check size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                  <span className="text-nota mt-1 px-1 tabular-nums">{m.timestamp}</span>
                </li>
              ))}

              {isLoading && (
                <li className="text-nota font-bold flex items-center gap-2" role="status">
                  <span className="size-2 rounded-full bg-acento motion-safe:animate-respirar" aria-hidden="true" />
                  {t('concierge.thinking')}
                </li>
              )}
              <li ref={messagesEndRef} aria-hidden="true" />
            </ol>

            <p className="sr-only" aria-live="polite">
              {aviso}
            </p>

            <div className="px-4 py-2 border-t border-divisor flex items-center gap-2 overflow-x-auto">
              {quickChips.map((chip, idx) => (
                <button key={idx} type="button" onClick={() => handleSend(chip)} disabled={isLoading} className={`${opcion(false)} whitespace-nowrap shrink-0`}>
                  {chip}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-divisor flex items-end gap-2"
            >
              <div className="flex-1">
                <label htmlFor="concierge-pregunta" className="sr-only">
                  {t('concierge.messageLabel')}
                </label>
                <input
                  id="concierge-pregunta"
                  name="pregunta"
                  type="text"
                  autoComplete="off"
                  data-autofoco
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t('concierge.inputPlaceholder')}
                  className={campo}
                />
              </div>
              <button type="submit" disabled={!input.trim() || isLoading} aria-label={t('concierge.send')} className={botonIcono}>
                <Send size={18} aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
