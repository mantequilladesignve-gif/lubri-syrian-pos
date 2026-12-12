export interface BcvFetchResult {
  rate: number;
  sourceName: string;
  fetchedAtIso: string;
}

export async function fetchOfficialBcvRate(): Promise<BcvFetchResult> {
  // Primary: ve.dolarapi.com oficial BCV endpoint
  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);
    const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', {
      signal: controller.signal,
      cache: 'no-store',
    });
    window.clearTimeout(timeoutId);

    if (res.ok) {
      const data = (await res.json()) as {
        promedio?: number;
        precio?: number;
        fechaActualizacion?: string;
      };
      const candidate = Number(data.promedio ?? data.precio);
      if (Number.isFinite(candidate) && candidate > 0) {
        return {
          rate: Math.round(candidate * 100) / 100,
          sourceName: 'BCV · DolarAPI',
          fetchedAtIso: data.fechaActualizacion || new Date().toISOString(),
        };
      }
    }
  } catch {
    // Fallback to secondary API below
  }

  // Fallback: pydolarve.org BCV endpoint
  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);
    const res = await fetch('https://pydolarve.org/api/v1/dollar?page=bcv', {
      signal: controller.signal,
      cache: 'no-store',
    });
    window.clearTimeout(timeoutId);

    if (res.ok) {
      const data = (await res.json()) as {
        monitors?: { usd?: { price?: number } };
        datetime?: { date?: string };
      };
      const candidate = Number(data?.monitors?.usd?.price);
      if (Number.isFinite(candidate) && candidate > 0) {
        return {
          rate: Math.round(candidate * 100) / 100,
          sourceName: 'BCV · PyDolarVe',
          fetchedAtIso: new Date().toISOString(),
        };
      }
    }
  } catch {
    // Both APIs failed
  }

  throw new Error(
    'No se pudo consultar la tasa oficial del BCV en este momento. Puedes activar el Modo Manual para ingresar la tasa del día.'
  );
}
