import React from 'react';
import { useApp } from '../context/AppContext';
import { getTranslation } from '../lib/i18n';
import { QUIZ_JA_REVISADO } from '../lib/quiz';
import { EncabezadoPagina } from '../components/linterna';
import { QuizEresLoQueComes } from '../components/interactivo/QuizEresLoQueComes';

/** /eres-lo-que-comes: the quiz on its own page, the link inside the shared story image. */
export const EresLoQueComes: React.FC = () => {
  const { locale } = useApp();
  const idioma = locale === 'ja' && !QUIZ_JA_REVISADO ? 'en' : locale;
  const titulo = getTranslation(idioma, 'quiz.titulo');

  React.useEffect(() => {
    document.title = `${titulo} · Kaonashi`;
  }, [titulo]);

  return (
    <div className="max-w-2xl mx-auto px-margen pt-bloque lg:pt-seccion pb-seccion space-y-bloque" lang={idioma}>
      <EncabezadoPagina kanji="食" titulo={titulo}>
        <p>{getTranslation(idioma, 'quiz.intro')}</p>
      </EncabezadoPagina>
      <QuizEresLoQueComes encabezado={false} />
    </div>
  );
};
