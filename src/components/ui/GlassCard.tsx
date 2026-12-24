import React from 'react';

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  /** Carte cliquable : bordure plus marquée au survol (souris). Sans effet sans `onClick`. */
  hoverEffect?: boolean;
}

// Bloc de contenu : surface pleine et bordure fine. (Nom historique conservé.)
export const GlassCard: React.FC<GlassCardProps> = ({ children, className = '', hoverEffect = false, ...props }) => {
  const interactive = hoverEffect && typeof props.onClick === 'function';
  return (
    <div
      className={`glass-card rounded-xl p-4 sm:p-5 ${
        interactive ? 'cursor-pointer transition-colors duration-150 hover:border-line-strong active:bg-surface-muted' : ''
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
