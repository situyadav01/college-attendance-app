import { createContext, useCallback, useContext, useEffect, useState } from "react";
import api from "../api/axios";
import { applyBrandColor } from "../lib/brandTheme";

const CollegeCtx = createContext(null);
export const useCollege = () => useContext(CollegeCtx);

export function CollegeProvider({ children }) {
  const [initialized, setInitialized] = useState(true);
  const [college, setCollege] = useState(null);
  const [ready, setReady] = useState(false);

  const syncBrand = useCallback((info) => {
    // Uses backend primaryColor when available (future College Settings field),
    // otherwise falls back to default deep-blue palette in tokens.css.
    const serverColor = info?.settings?.primaryColor || info?.primaryColor || null;
    applyBrandColor(serverColor);
  }, []);

  const refreshCollege = useCallback(async () => {
    try {
      const { data } = await api.get("/setup/status");
      const info = data.data;
      setInitialized(Boolean(info?.initialized));
      setCollege(info?.college || null);
      syncBrand(info?.college);
      if (info?.college?.name) {
        document.title = `${info.college.name} — Attendance Portal`;
      }
    } catch {
      // Keep safe defaults if API is temporarily unreachable
    } finally {
      setReady(true);
    }
  }, [syncBrand]);

  useEffect(() => {
    refreshCollege();
  }, [refreshCollege]);

  return (
    <CollegeCtx.Provider value={{ initialized, college, ready, refreshCollege }}>
      {children}
    </CollegeCtx.Provider>
  );
}
