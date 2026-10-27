// Lit un PDF sur l'entrée standard et écrit son texte (JSON : lignes) sur la sortie.
// Les tests Jest ne peuvent pas charger pdf.js (module ES) : ils passent par ce petit processus.
const { extractPdfLines } = require('../src/utils/pdfText');

const chunks = [];
process.stdin.on('data', (chunk) => chunks.push(chunk));
process.stdin.on('end', async () => {
  try {
    process.stdout.write(JSON.stringify(await extractPdfLines(Buffer.concat(chunks))));
  } catch (err) {
    process.stderr.write(err.message);
    process.exit(1);
  }
});
