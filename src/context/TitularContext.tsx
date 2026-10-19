import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { titulares as api } from '@/api';
import type { Titular } from '@/types';

interface TitularCtx {
  titulares: Titular[];
  activoId:  number | null; // null = todos
  activo:    Titular | null;
  setActivoId: (id: number | null) => void;
  recargar: () => void;
}

const Ctx = createContext<TitularCtx>({
  titulares: [], activoId: null, activo: null,
  setActivoId: () => {}, recargar: () => {},
});

export function TitularProvider({ children }: { children: React.ReactNode }) {
  const [lista, setLista] = useState<Titular[]>([]);
  const [activoId, setActivoIdState] = useState<number | null>(() => {
    try {
      const v = localStorage.getItem('titular_activo_id');
      return v ? Number(v) : null;
    } catch { return null; }
  });

  const cargar = useCallback(async () => {
    try {
      const data = await api.listar();
      setLista(data);
      // Si sólo hay un titular, seleccionarlo automáticamente
      if (data.length === 1 && activoId === null) {
        setActivoIdState(data[0].id);
      }
    } catch { /* silencioso en inicio */ }
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { cargar(); }, [cargar]);

  const setActivoId = (id: number | null) => {
    setActivoIdState(id);
    try {
      if (id === null) localStorage.removeItem('titular_activo_id');
      else localStorage.setItem('titular_activo_id', String(id));
    } catch { /* ignorar */ }
  };

  const activo = lista.find(t => t.id === activoId) ?? null;

  return (
    <Ctx.Provider value={{ titulares: lista, activoId, activo, setActivoId, recargar: cargar }}>
      {children}
    </Ctx.Provider>
  );
}

export function useTitular() { return useContext(Ctx); }
