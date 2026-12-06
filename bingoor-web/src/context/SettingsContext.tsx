'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { fetchPublicSettings } from '../api/catalog';
import { setGeoMaps } from '../lib/geo';
import { PublicSettings } from '../lib/types';

/** Shop-wide settings (festival tab, app links, COD note), fetched once for header, nav and footer. */
const SettingsContext = createContext<PublicSettings | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<PublicSettings | null>(null);

  useEffect(() => {
    fetchPublicSettings()
      .then((next) => {
        // Address lookups use Google when the admin saved a Maps key.
        setGeoMaps(next?.maps);
        setSettings(next);
      })
      .catch(() => setGeoMaps(null)); // works without them; just stop address lookups from waiting
  }, []);

  return <SettingsContext.Provider value={settings}>{children}</SettingsContext.Provider>;
}

export function useSettings(): PublicSettings | null {
  return useContext(SettingsContext);
}
