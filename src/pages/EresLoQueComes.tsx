import React from 'react';
import { useApp } from '../context/AppContext';
import { getTranslation } from '../lib/i18n';
import { QUIZ_JA_REVISADO } from '../lib/quiz';
import { rotulo } from '../components/carta-viva/ui';
import { QuizEresLoQueComes } from '../components/carta-viva/QuizEresLoQueComes';

/** /eres-lo-que-comes: the quiz on its own page, the link inside the shared story image. */
export const EresLoQueComes: React.FC = () => {
  const { locale } = useApp();
  const idioma = locale === 'ja' && !QUIZ_JA_REVISADO ? 'en' : locale;
  const titulo = getTranslation(idioma, 'quiz.titulo');

  React.useEffect(() => {
    document.title = `${titulo} · Kaonashi`;
  }, [titulo]);

  return (
    <div className="carta-viva bg-papel text-tinta font-carta" lang={idioma}>
      <div className="max-w-3xl mx-auto px-orilla pt-10 lg:pt-16 pb-24 space-y-12">
        {/* Same violet block as the home card that leads here. */}
        <header className="sobre-violeta rounded-bloque bg-violeta text-papel px-8 py-12 sm:px-12 sm:py-14 space-y-4">
          <p className={rotulo}>{titulo}</p>
          <h1 className="font-light text-titulo text-balance">{getTranslation(idioma, 'quiz.preguntaPortada')}</h1>
          <p className="text-lectura-grande max-w-[46ch]">{getTranslation(idioma, 'quiz.invitacion')}</p>
        </header>
        <QuizEresLoQueComes encabezado={false} />
      </div>
    </div>
  );
};
