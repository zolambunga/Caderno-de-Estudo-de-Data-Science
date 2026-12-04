// Uso:  node generate-keys.js o.teu@email.com
// (não precisa de instalar nada, só do Node 18+)
const crypto = require('crypto');
const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const email = process.argv[2] || 'o.teu@email.com';
const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
console.log('\nCopia estas 4 linhas para Vercel > Settings > Environment Variables:\n');
console.log('APP_KEY=' + b64u(crypto.randomBytes(24)));
console.log('VAPID_PUBLIC_KEY=' + b64u(ecdh.getPublicKey()));
console.log('VAPID_PRIVATE_KEY=' + b64u(ecdh.getPrivateKey()));
console.log('VAPID_SUBJECT=mailto:' + email);
console.log('\nGuarda o APP_KEY num sítio seguro: vais colá-lo no site (Definições) e no cron-job.org.');
if (!process.argv[2]) console.log('Dica: corre  node generate-keys.js o-teu-email@gmail.com  para já sair com o teu email.');
