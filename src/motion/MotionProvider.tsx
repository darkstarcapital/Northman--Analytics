import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { MotionConfig, useReducedMotion } from 'motion/react';

const NmReducedMotionContext = createContext<boolean>(false);

function readDomReducedMotion(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-reduced-motion') === 'true';
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const [domReduced, setDomReduced] = useState<boolean>(readDomReducedMotion);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const el = document.documentElement;
    const sync = () => setDomReduced(el.getAttribute('data-reduced-motion') === 'true');
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(el, {
      attributes: true,
      attributeFilter: ['data-reduced-motion'],
    });

    return () => observer.disconnect();
  }, []);

  return (
    <MotionConfig reducedMotion={domReduced ? 'always' : 'user'}>
      <NmReducedMotionBridge domReduced={domReduced}>{children}</NmReducedMotionBridge>
    </MotionConfig>
  );
}

function NmReducedMotionBridge({
  domReduced,
  children,
}: {
  domReduced: boolean;
  children: ReactNode;
}) {
  const systemReduced = useReducedMotion();
  const isReduced = Boolean(domReduced || systemReduced);
  return (
    <NmReducedMotionContext.Provider value={isReduced}>
      {children}
    </NmReducedMotionContext.Provider>
  );
}

/**
 * True when either OS `prefers-reduced-motion: reduce` OR the user's
 * NorthMan Settings `data-reduced-motion="true"` toggle is enabled.
 */
export function useNmReducedMotion(): boolean {
  return useContext(NmReducedMotionContext);
}
