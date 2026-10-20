// Validación de NIF/NIE (personas físicas) y CIF (personas jurídicas) españoles.

const NIF_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';
const CIF_SOLO_DIGITO  = ['A', 'B', 'E', 'H'];
const CIF_SOLO_LETRA   = ['K', 'N', 'P', 'Q', 'R', 'S', 'U', 'V', 'W'];
const CIF_CONTROL_LETRA = 'JABCDEFGHI';

function normalizar(valor: string): string {
  return valor.trim().toUpperCase().replace(/[\s-]/g, '');
}

export type TipoDocumento = 'nif' | 'cif' | 'desconocido';

export function tipoDocumento(valor: string): TipoDocumento {
  const v = normalizar(valor);
  if (/^\d{8}[A-Z]$/.test(v) || /^[XYZ]\d{7}[A-Z]$/.test(v)) return 'nif';
  if (/^[ABCDEFGHJKLMNPQRSUVW]\d{7}[0-9A-J]$/.test(v)) return 'cif';
  return 'desconocido';
}

/** Valida DNI (8 dígitos + letra) o NIE (X/Y/Z + 7 dígitos + letra) con su letra de control. */
export function validarNif(valor: string): boolean {
  const v = normalizar(valor);

  const dni = v.match(/^(\d{8})([A-Z])$/);
  if (dni) {
    const num = parseInt(dni[1], 10);
    return NIF_LETTERS[num % 23] === dni[2];
  }

  const nie = v.match(/^([XYZ])(\d{7})([A-Z])$/);
  if (nie) {
    const prefijo = { X: '0', Y: '1', Z: '2' }[nie[1]]!;
    const num = parseInt(prefijo + nie[2], 10);
    return NIF_LETTERS[num % 23] === nie[3];
  }

  return false;
}

/** Valida CIF (letra + 7 dígitos + dígito/letra de control) con el algoritmo oficial. */
export function validarCif(valor: string): boolean {
  const v = normalizar(valor);
  const m = v.match(/^([ABCDEFGHJKLMNPQRSUVW])(\d{7})([0-9A-J])$/);
  if (!m) return false;

  const [, letra, digitos, control] = m;

  let sumaPar = 0;
  let sumaImpar = 0;
  for (let i = 0; i < digitos.length; i++) {
    const d = parseInt(digitos[i], 10);
    if (i % 2 === 0) {
      let doble = d * 2;
      if (doble > 9) doble -= 9;
      sumaImpar += doble;
    } else {
      sumaPar += d;
    }
  }
  const total = sumaPar + sumaImpar;
  const digitoControl = (10 - (total % 10)) % 10;
  const letraControl = CIF_CONTROL_LETRA[digitoControl];

  if (CIF_SOLO_DIGITO.includes(letra)) return control === String(digitoControl);
  if (CIF_SOLO_LETRA.includes(letra))  return control === letraControl;
  // Letras ambiguas (C, D, F, G, J, L, M): aceptan dígito o letra
  return control === String(digitoControl) || control === letraControl;
}

/** Valida un IBAN mediante el dígito de control ISO 7064 (mod 97), válido para cualquier país. */
export function validarIban(valor: string): boolean {
  const v = normalizar(valor);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v)) return false;

  // Mover los 4 primeros caracteres al final y convertir letras a números (A=10 … Z=35).
  const reordenado = v.slice(4) + v.slice(0, 4);
  const numerico = reordenado.replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  try {
    return BigInt(numerico) % 97n === 1n;
  } catch {
    return false;
  }
}
