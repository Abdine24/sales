import React, { createContext, useContext, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft } from 'lucide-react';
import { useIsMobile } from '../../hooks/useIsMobile';
import { Modal } from './Modal';
import { EASE_DRAWER, useDialogBehavior } from './useDialogBehavior';

interface SousPageProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: React.ComponentProps<typeof Modal>['maxWidth'];
}

/** Bas de la page ouverte, où se place l'action principale (voir PiedPage). */
const PiedPageContext = createContext<HTMLElement | null>(null);

/**
 * Écran de second niveau : au téléphone, une page entière qui entre par la droite, avec sa flèche
 * de retour, comme dans une application native ; à l'ordinateur, une fenêtre centrée.
 */
export const SousPage: React.FC<SousPageProps> = ({ maxWidth, ...props }) =>
  useIsMobile(767) ? <PageEntrante {...props} /> : <Modal {...props} maxWidth={maxWidth} />;

const PageEntrante: React.FC<SousPageProps> = ({ isOpen, onClose, title, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const titreId = useId();
  const [pied, setPied] = useState<HTMLElement | null>(null);
  useDialogBehavior(isOpen, ref, onClose);

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titreId}
          tabIndex={-1}
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%', transition: { duration: 0.2, ease: EASE_DRAWER } }}
          transition={{ duration: 0.28, ease: EASE_DRAWER }}
          className="fixed inset-0 z-40 flex flex-col bg-canvas pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-ink focus:outline-none"
        >
          <header className="safe-top shrink-0 border-b border-line bg-surface">
            <div className="flex h-14 items-center gap-1 px-1">
              <button type="button" onClick={onClose} aria-label="Retour" className="touch-target flex items-center justify-center rounded-lg text-accent-ink active:bg-accent-soft">
                <ChevronLeft className="h-7 w-7" />
              </button>
              <h1 id={titreId} className="min-w-0 flex-1 truncate pr-4 text-lg font-semibold text-ink">{title}</h1>
            </div>
          </header>
          <div className="scroll-area min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            <div className="p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              <PiedPageContext.Provider value={pied}>{children}</PiedPageContext.Provider>
            </div>
          </div>
          <div ref={setPied} className="shrink-0" />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

/**
 * Action principale d'un écran : toujours visible en bas de la page au téléphone, à la suite du
 * contenu ailleurs. Un bouton d'envoi y porte l'attribut `form`, car il sort de son formulaire.
 */
export const PiedPage: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pied = useContext(PiedPageContext);
  if (!pied) return <>{children}</>;
  return createPortal(
    <div className="border-t border-line bg-surface px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">{children}</div>,
    pied
  );
};

/** Bloc de contenu : pleine largeur au téléphone, sans cadre quand il est déjà dans un panneau. */
export const Bloc: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`-mx-4 border-y border-line bg-surface p-4 md:mx-0 md:border-0 md:bg-transparent md:p-0 ${className}`}>{children}</div>
);
