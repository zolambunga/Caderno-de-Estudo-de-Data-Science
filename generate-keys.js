cd// Uso:  node generate-keys.js o.teu@email.com
//       node generate-keys.js --password "a tua frase secreta comprida"   (gera APP_PASSWORD_HASH)
// Não precisa de instalar nada, só do Node 18+.
const crypto = require('crypto');
const b64u = b => Buffer.from(b).toString('base64url');
const args = process.argv.slice(2);
const pi = args.indexOf('--password');
if (pi > -1) {
  const pw = args[pi + 1] || '';
  const { strength, hashPassword } = require('./lib/auth');
  const s = strength(pw);
  if (!s.ok) { console.log('\nPalavra-passe fraca: ' + s.problems.join('; ') + '.\n'); process.exit(1); }
  console.log('\nCopia esta linha para Vercel > Settings > Environment Variables:\n');
  console.log('APP_PASSWORD_HASH=' + hashPassword(pw));
  console.log('\nÉ só o "hash": a palavra-passe em si não fica guardada em lado nenhum. Não a esqueças.');
  process.exit(0);
}
const email = args[0] || 'o.teu@email.com';
const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
console.log('\nCopia estas linhas para Vercel > Settings > Environment Variables:\n');
console.log('APP_KEY=' + b64u(crypto.randomBytes(24)));
console.log('SESSION_SECRET=' + b64u(crypto.randomBytes(32)));
console.log('VAPID_PUBLIC_KEY=' + b64u(ecdh.getPublicKey()));
console.log('VAPID_PRIVATE_KEY=' + b64u(ecdh.getPrivateKey()));
console.log('VAPID_SUBJECT=mailto:' + email);
console.log('\nA APP_KEY é a chave de máquina (cron-job.org e check.js). Para entrares na app, gera a tua palavra-passe com:');
console.log('  node generate-keys.js --password "uma frase comprida que só tu sabes"');
if (!args[0]) console.log('Dica: corre  node generate-keys.js o-teu-email@gmail.com  para já sair com o teu email.');
