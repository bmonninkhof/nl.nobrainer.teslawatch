// Geen vast ntfy-topic in de code: bij de eerste start wordt een eigen, willekeurig topic gemaakt (v5.16)
const fs = require('fs'), path = require('path'), vm = require('vm');
const { eis, klaar } = require('./nep-chrome');
const bron = fs.readFileSync(path.join(__dirname, '..', 'extensie', 'config.js'), 'utf8');
const omgeving = sync => {
  const ctx = { crypto: require('crypto').webcrypto, chrome: { storage: { sync: { get: async () => ({ instellingen: sync.instellingen }), set: async o => Object.assign(sync, o) } } } };
  vm.createContext(ctx); vm.runInContext(bron, ctx); return ctx;
};
(async () => {
  const leeg = {}, a = omgeving(leeg);
  const t1 = await vm.runInContext('zorgVoorTopic()', a);
  eis('nieuwe installatie krijgt een geldig, willekeurig topic', /^teslawatch-[a-z0-9]{16}$/.test(t1), t1);
  eis('topic wordt bewaard', leeg.instellingen?.topic === t1);
  eis('tweede keer hetzelfde topic', await vm.runInContext('zorgVoorTopic()', a) === t1);
  const t2 = await vm.runInContext('zorgVoorTopic()', omgeving({}));
  eis('elke installatie een ander topic', t2 !== t1);
  const bestaand = { instellingen: { topic: 'mijn-eigen-topic', kleuren: ['quicksilver'] } };
  eis('bestaand topic blijft ongewijzigd', await vm.runInContext('zorgVoorTopic()', omgeving(bestaand)) === 'mijn-eigen-topic' && bestaand.instellingen.kleuren.length === 1);
  const zonder = { instellingen: { kleuren: ['quicksilver'] } }; await vm.runInContext('zorgVoorTopic()', omgeving(zonder));
  eis('overige instellingen blijven behouden', zonder.instellingen.kleuren[0] === 'quicksilver' && geldig(zonder.instellingen.topic));
  eis('geen vast topic meer in de code', !/STANDAARD_TOPIC|topic: *'[^']+'/.test(bron));
  klaar();
})();
function geldig(t) { return /^[A-Za-z0-9_-]{1,64}$/.test(t); }
