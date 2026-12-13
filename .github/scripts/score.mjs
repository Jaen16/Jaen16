// Valida un score enviado desde el juego (como issue) y actualiza el ranking.
// Entradas por variables de entorno: ISSUE_TITLE, ISSUE_BODY, ISSUE_USER.
// Salidas: leaderboard.json, README.md, comment.md y GITHUB_OUTPUT (accepted, score).
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

const SALT = 'SHIPIT-JAEN16-v1';
const TOP = 10;
const START = '<!-- LEADERBOARD:START -->';
const END = '<!-- LEADERBOARD:END -->';

const title = process.env.ISSUE_TITLE || '';
const body = process.env.ISSUE_BODY || '';
const user = process.env.ISSUE_USER || '';

function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

function output(key, value) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}

function reject(reason) {
  writeFileSync('comment.md', `No pude registrar este score: ${reason}\n\nJuega de nuevo desde el perfil y usa el botón **Publicar en el ranking** sin editar el texto. 🙂\n`);
  output('accepted', 'false');
  console.log('Rechazado:', reason);
  process.exit(0);
}

const field = name => {
  const m = body.match(new RegExp(`^${name}:\\s*([A-Za-z0-9]+)\\s*$`, 'm'));
  return m ? m[1] : null;
};

if (!/^[A-Za-z0-9-]{1,39}$/.test(user)) reject('usuario no válido.');
const titleScore = (title.match(/score:\s*(\d+)/i) || [])[1];
const score = Number(field('score'));
const time = Number(field('time'));
const seed = field('seed');
const check = field('check');

if (!seed || !check || !Number.isInteger(score) || !Number.isInteger(time)) reject('faltan datos del juego.');
if (String(score) !== titleScore) reject('el título y el score no coinciden.');
if (score < 1 || score > 5000) reject('score fuera de rango.');
if (fnv(`${score}|${time}|${seed}|${SALT}`) !== check) reject('la firma del score no es válida.');
// Cada muro aparece como mínimo cada ~0,7 s y vale 1 punto (+2 si recoges el check).
const maxPossible = 3 * (Math.floor(time / 690) + 2);
if (score > maxPossible) reject('el score no es posible en ese tiempo de partida.');

const data = JSON.parse(readFileSync('leaderboard.json', 'utf8'));
data.players ||= [];
const now = new Date().toISOString();
const existing = data.players.find(p => p.user.toLowerCase() === user.toLowerCase());
let improved = true;
if (existing) {
  existing.plays = (existing.plays || 1) + 1;
  if (score > existing.score) { existing.score = score; existing.date = now; }
  else improved = false;
} else {
  data.players.push({ user, score, date: now, plays: 1 });
}
data.players.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
data.updated = now;
writeFileSync('leaderboard.json', JSON.stringify(data, null, 2) + '\n');

const rank = data.players.findIndex(p => p.user.toLowerCase() === user.toLowerCase()) + 1;
const medal = [1, 2, 3].map(n => `<img src="assets/icons/medal-${n}.svg" width="22" height="22" alt="${n}">`);
const fmt = d => new Date(d).toLocaleDateString('es-CR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Costa_Rica' });
const rows = data.players.slice(0, TOP).map((p, i) =>
  `| ${medal[i] || i + 1} | <img src="https://github.com/${p.user}.png?size=40" width="20" height="20" alt=""> [@${p.user}](https://github.com/${p.user}) | **${p.score}** | ${fmt(p.date)} |`
);
const plays = data.players.reduce((n, p) => n + (p.plays || 1), 0);
const table = [
  '| # | Jugador | Score | Fecha |',
  '|:-:|:--|:-:|:-:|',
  ...rows,
  '',
  `<sub>${data.players.length} jugador${data.players.length === 1 ? '' : 'es'} · ${plays} partida${plays === 1 ? '' : 's'} publicada${plays === 1 ? '' : 's'} · actualizado automáticamente</sub>`
].join('\n');

const readme = readFileSync('README.md', 'utf8');
const a = readme.indexOf(START), b = readme.indexOf(END);
if (a === -1 || b === -1) throw new Error('No encuentro los marcadores del ranking en README.md');
writeFileSync('README.md', readme.slice(0, a + START.length) + '\n' + table + '\n' + readme.slice(b));

writeFileSync('comment.md', improved
  ? `¡Score registrado! 🚀 **${score}** puntos. Vas en el puesto **#${rank}** de ${data.players.length}.\n\nEl ranking del perfil ya está actualizado: https://github.com/Jaen16\n`
  : `Gracias por jugar. Este score (**${score}**) no supera tu récord de **${existing.score}**, así que tu puesto sigue siendo el **#${rank}**.\n`);
output('accepted', 'true');
output('score', String(score));
console.log(`Aceptado: ${user} ${score} (puesto ${rank})`);
