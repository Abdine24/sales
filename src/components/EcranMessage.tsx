import React from 'react';

/** Écran plein : une situation expliquée, une action. */
export const EcranMessage: React.FC<{ titre: string; children: React.ReactNode; action?: React.ReactNode }> = ({ titre, children, action }) => (
  <div className="flex min-h-[100dvh] flex-col justify-center bg-canvas px-5 py-[calc(2rem+env(safe-area-inset-top))] sm:items-center">
    <div className="w-full sm:max-w-md">
      <h1 className="text-2xl font-semibold text-ink">{titre}</h1>
      <div className="mt-2 text-base text-ink-muted">{children}</div>
      {action && <div className="mt-6">{action}</div>}
    </div>
  </div>
);
