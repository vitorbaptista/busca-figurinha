/** Match spoken album section codes without guessing country/team names. */
export function matchSpokenTeamCode(
  transcripts: readonly string[],
  acceptedCodes: ReadonlySet<string>,
): string | null {
  for (const transcript of transcripts) {
    const direct = normalizeDirectCode(transcript);
    if (acceptedCodes.has(direct)) return direct;

    const spelled = tokensToCode(tokenize(transcript));
    if (spelled && acceptedCodes.has(spelled)) return spelled;
  }
  return null;
}

function normalizeDirectCode(value: string): string {
  return normalize(value).toUpperCase().replace(/[^A-Z0-9]+/g, '');
}

function tokenize(value: string): string[] {
  return normalize(value)
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter(Boolean);
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function tokensToCode(tokens: string[]): string | null {
  if (tokens.length === 0) return null;
  let code = '';
  for (const token of tokens) {
    const letter = LETTER_NAMES.get(token);
    if (!letter) return null;
    code += letter;
  }
  return code;
}

const LETTER_NAMES = new Map<string, string>([
  ['a', 'A'],
  ['b', 'B'],
  ['be', 'B'],
  ['c', 'C'],
  ['ce', 'C'],
  ['d', 'D'],
  ['de', 'D'],
  ['e', 'E'],
  ['f', 'F'],
  ['efe', 'F'],
  ['g', 'G'],
  ['ge', 'G'],
  ['h', 'H'],
  ['aga', 'H'],
  ['i', 'I'],
  ['j', 'J'],
  ['jota', 'J'],
  ['k', 'K'],
  ['ka', 'K'],
  ['ca', 'K'],
  ['l', 'L'],
  ['ele', 'L'],
  ['m', 'M'],
  ['eme', 'M'],
  ['n', 'N'],
  ['ene', 'N'],
  ['o', 'O'],
  ['p', 'P'],
  ['pe', 'P'],
  ['q', 'Q'],
  ['que', 'Q'],
  ['r', 'R'],
  ['erre', 'R'],
  ['s', 'S'],
  ['esse', 'S'],
  ['t', 'T'],
  ['te', 'T'],
  ['u', 'U'],
  ['v', 'V'],
  ['ve', 'V'],
  ['w', 'W'],
  ['dabliu', 'W'],
  ['x', 'X'],
  ['xis', 'X'],
  ['y', 'Y'],
  ['ipsilon', 'Y'],
  ['z', 'Z'],
  ['ze', 'Z'],
]);
