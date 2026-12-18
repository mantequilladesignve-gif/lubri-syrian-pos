const UNITS = [
  '',
  'UNO',
  'DOS',
  'TRES',
  'CUATRO',
  'CINCO',
  'SEIS',
  'SIETE',
  'OCHO',
  'NUEVE',
];

const TEENS = [
  'DIEZ',
  'ONCE',
  'DOCE',
  'TRECE',
  'CATORCE',
  'QUINCE',
  'DIECISÉIS',
  'DIECISIETE',
  'DIECIOCHO',
  'DIECINUEVE',
];

const TENS = [
  '',
  'DIEZ',
  'VEINTE',
  'TREINTA',
  'CUARENTA',
  'CINCUENTA',
  'SESENTA',
  'SETENTA',
  'OCHENTA',
  'NOVENTA',
];

const HUNDREDS = [
  '',
  'CIENTO',
  'DOSCIENTOS',
  'TRESCIENTOS',
  'CUATROCIENTOS',
  'QUINIENTOS',
  'SEISCIENTOS',
  'SETECIENTOS',
  'OCHOCIENTOS',
  'NOVECIENTOS',
];

function convertBelowThousand(n: number, apocopate: boolean): string {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';

  const c = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];

  if (c > 0) parts.push(HUNDREDS[c]);

  if (rest > 0) {
    if (rest < 10) {
      parts.push(rest === 1 && apocopate ? 'UN' : UNITS[rest]);
    } else if (rest < 20) {
      parts.push(TEENS[rest - 10]);
    } else if (rest === 20) {
      parts.push('VEINTE');
    } else if (rest < 30) {
      const unit = rest - 20;
      const twentiesMap = [
        '',
        apocopate ? 'VEINTIÚN' : 'VEINTIUNO',
        'VEINTIDÓS',
        'VEINTITRÉS',
        'VEINTICUATRO',
        'VEINTICINCO',
        'VEINTISÉIS',
        'VEINTISIETE',
        'VEINTIOCHO',
        'VEINTINUEVE',
      ];
      parts.push(twentiesMap[unit]);
    } else {
      const d = Math.floor(rest / 10);
      const u = rest % 10;
      if (u === 0) {
        parts.push(TENS[d]);
      } else {
        const unitWord = u === 1 && apocopate ? 'UN' : UNITS[u];
        parts.push(`${TENS[d]} Y ${unitWord}`);
      }
    }
  }

  return parts.join(' ');
}

function convertIntegerToSpanishWords(num: number): string {
  if (num === 0) return 'CERO';
  const parts: string[] = [];

  const millions = Math.floor(num / 1_000_000);
  const remainderAfterMillions = num % 1_000_000;

  if (millions > 0) {
    if (millions === 1) {
      parts.push('UN MILLÓN');
    } else {
      parts.push(`${convertBelowThousand(millions, true)} MILLONES`);
    }
  }

  const thousands = Math.floor(remainderAfterMillions / 1_000);
  const units = remainderAfterMillions % 1_000;

  if (thousands > 0) {
    if (thousands === 1) {
      parts.push('MIL');
    } else {
      parts.push(`${convertBelowThousand(thousands, true)} MIL`);
    }
  }

  if (units > 0) {
    parts.push(convertBelowThousand(units, false));
  }

  return parts.join(' ').trim();
}

export function formatAmountInWordsBs(amount: number): string {
  const safe = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
  const integerPart = Math.floor(safe);
  const cents = Math.round((safe - integerPart) * 100);
  const centsText = String(cents === 100 ? 0 : cents).padStart(2, '0');
  const words = convertIntegerToSpanishWords(cents === 100 ? integerPart + 1 : integerPart);
  return `${words} CON ${centsText}/100 Bs.`;
}
