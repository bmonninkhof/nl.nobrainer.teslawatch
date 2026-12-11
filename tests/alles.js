// Draait alle tests: node tests/alles.js (of npm test)
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
let fout = 0;
for (const f of fs.readdirSync(__dirname).filter(f => /^test-.*\.js$/.test(f)).sort()) {
  try { const uit = execFileSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8' }); console.log(`OK    ${f}`); if (process.argv.includes('-v')) console.log(uit); }
  catch (e) { fout++; console.log(`FOUT  ${f}\n${e.stdout || e.message}`); }
}
console.log(fout ? `\n${fout} testbestand(en) met fouten` : '\nAlle tests geslaagd');
process.exitCode = fout ? 1 : 0;
