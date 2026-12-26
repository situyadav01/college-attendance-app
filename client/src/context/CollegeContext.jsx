import { createContext, useCallback, useContext, useEffect, useState } from "react";
import api from "../api/axios";

const CollegeCtx = createContext(null);
export const useCollege = () => useContext(CollegeCtx);

export function CollegeProvider({ children }) {
  const [initialized, setInitialized] = useState(true);
  const [college, setCollege] = useState(null);
  const [ready, setReady] = useState(false);

  const refreshCollege = useCallback(async () => {
    try {
      const { data } = await api.get("/setup/status");
      const info = data.data;
      setInitialized(Boolean(info?.initialized));
      setCollege(info?.college || null);
      if (info?.college?.name) {
        document.title = `${info.college.name} — Attendance Portal`;
      }
    } catch {
      // Keep safe defaults if API is temporarily unreachable
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    refreshCollege();
  }, [refreshCollege]);

  return (
    <CollegeCtx.Provider value={{ initialized, college, ready, refreshCollege }}>
      {children}
    </CollegeCtx.Provider>
  );
}
