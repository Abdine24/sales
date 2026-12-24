import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children?: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'glass' | 'success';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  icon?: React.ReactNode;
  /** Action en cours : bouton désactivé, libellé conservé. */
  loading?: boolean;
}

const NEUTRE = 'bg-surface text-ink border border-line-strong hover:bg-surface-muted active:bg-surface-muted';

const VARIANTES = {
  primary: 'bg-accent text-white hover:bg-accent-hover active:bg-accent-hover',
  secondary: NEUTRE,
  glass: NEUTRE,
  danger: 'bg-rose-600 text-white hover:bg-rose-700 active:bg-rose-700',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 active:bg-emerald-700',
  ghost: 'text-accent-ink hover:bg-accent-soft active:bg-accent-soft',
};

// Bouton unique de l'application. Cible tactile de 44 px sur téléphone (52 px pour l'action
// principale d'un écran), hauteur compacte à partir de md. Sans texte : carré, avec un
// `aria-label` obligatoire côté appelant.
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ children, variant = 'primary', size = 'md', className = '', icon, disabled, loading, ...props }, ref) => {
    const iconOnly = !children;
    const taille = iconOnly
      ? { sm: 'min-w-11 min-h-11 md:min-w-9 md:min-h-9', md: 'min-w-11 min-h-11 md:min-w-10 md:min-h-10', lg: 'min-w-12 min-h-12' }[size]
      : {
          sm: 'min-h-11 md:min-h-9 px-3.5 text-sm gap-1.5',
          md: 'min-h-11 md:min-h-10 px-4 text-sm gap-2',
          lg: 'min-h-[52px] md:min-h-12 px-5 text-base gap-2',
        }[size];

    return (
      <button
        ref={ref}
        className={`inline-flex items-center justify-center shrink-0 font-semibold rounded-lg select-none transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 ${taille} ${VARIANTES[variant]} ${className}`}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {icon && <span className="shrink-0 inline-flex">{icon}</span>}
        {children && <span className="inline-flex items-center gap-1.5">{children}</span>}
      </button>
    );
  }
);

Button.displayName = 'Button';
