import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ProductWebsite } from './components/ProductWebsite';
import { LivingHyperframeStudio } from './components/v2/LivingHyperframeStudio';
import type { StudioMode } from './types/livingHyperframe';

function parseLocationHash(): {
  view: 'website' | 'app';
  studioMode: StudioMode;
} {
  if (typeof window === 'undefined') {
    return { view: 'app', studioMode: 'guided' };
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') {
    return { view: 'app', studioMode: 'guided' };
  }
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  if (
    raw === 'home' ||
    raw === 'website' ||
    raw === 'features' ||
    raw === 'workflow' ||
    raw === 'ecosystem'
  ) {
    return { view: 'website', studioMode: 'guided' };
  }
  if (raw === 'composer') {
    return { view: 'app', studioMode: 'composer' };
  }
  return { view: 'app', studioMode: 'guided' };
}

export default function App() {
  const initialRoute = useMemo(() => parseLocationHash(), []);
  const [viewMode, setViewMode] = useState<'website' | 'app'>(initialRoute.view);
  const [studioMode, setStudioMode] = useState<StudioMode>(initialRoute.studioMode);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseLocationHash();
      setViewMode(next.view);
      setStudioMode(next.studioMode);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleLaunchStudio = useCallback((mode: StudioMode = 'guided') => {
    setStudioMode(mode);
    setViewMode('app');
    try {
      window.history.replaceState(null, '', mode === 'composer' ? '#composer' : '#guided');
    } catch {
      // Ignore sandboxed history errors
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenProductSite = useCallback(() => {
    setViewMode('website');
    try {
      window.history.replaceState(null, '', '#home');
    } catch {
      // Ignore sandboxed history errors
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleStudioModeChange = useCallback((nextMode: StudioMode) => {
    setStudioMode(nextMode);
    try {
      window.history.replaceState(
        null,
        '',
        nextMode === 'composer' ? '#composer' : '#guided'
      );
    } catch {
      // Ignore sandboxed history errors
    }
  }, []);

  if (viewMode === 'website') {
    return <ProductWebsite onLaunchStudio={handleLaunchStudio} />;
  }

  return (
    <LivingHyperframeStudio
      studioMode={studioMode}
      onStudioModeChange={handleStudioModeChange}
      onOpenProductSite={handleOpenProductSite}
    />
  );
}
