/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function setup(options = {}) {
  const receipts = new Map();
  const remote = { donors: [], transactions: [], refunds: [] };
  const calls = [];
  let failOnce = options.failOnce;
  const profile = { email: 'buyer@example.invalid', first_name: 'Jane', last_name: 'Doe',
    phone: '555-555-5555', address1: '123 Main St', city: 'Brooklyn', state: 'NY', zip: '11201', country: 'United States' };
  const payment = { id: 'pi_test', status: 'succeeded', livemode: true, created: 1794000000,
    currency: 'usd', amount_received: 3600, latest_charge: 'ch_test', metadata: { userId: 'user', spins: '2' } };
  const charge = { amount: 3600, amount_refunded: 0, refunded: false };
  const ledger = { user_id: 'user', spins: 2, amount: 3600 };
  const db = { from(table) {
    let operation = 'select', payload, key, conditions = [];
    const query = {
      upsert(value) { operation = 'insert'; payload = value; return query; },
      update(value) { operation = 'update'; payload = value; return query; },
      select() { return query; }, eq(column, value) { if (column === 'key') key = value; return query; },
      is(column, value) { conditions.push([column, value]); return query; },
      single() { return query; }, maybeSingle() { return query; },
      then(resolve, reject) {
        return Promise.resolve().then(() => {
          if (table === 'profiles') return { data: profile };
          if (table === 'payment_logs') return { data: options.noLedger ? null : ledger };
          if (operation === 'insert') {
            if (!receipts.has(payload.key)) receipts.set(payload.key, { remote_id: null, write_started_at: null });
            return {};
          }
          const row = receipts.get(key);
          if (operation === 'select') return { data: row ? { ...row } : null };
          if (conditions.some(([column, value]) => row[column] !== value)) return { data: [] };
          Object.assign(row, payload);
          return { data: [{ key }] };
        }).then(resolve, reject);
      },
    };
    return query;
  } };
  const env = { BLOOMERANG_ENABLED: 'true', BLOOMERANG_API_KEY: 'secret', BLOOMERANG_FUND_ID: '10', BLOOMERANG_CAMPAIGN_ID: '20', ...options.env };
  async function fetch(url, init) {
    const path = new URL(url).pathname.replace('/v2', '');
    calls.push({ path, ...init });
    assert.equal(init.headers['X-API-KEY'], 'secret');
    const collection = path.includes('constituent') ? remote.donors : path.includes('refund') ? remote.refunds : remote.transactions;
    if (init.method === 'GET') {
      if (path.startsWith('/constituents')) return { ok: true, json: async () => ({ Results: collection, TotalFiltered: collection.length }) };
      return { ok: true, json: async () => ({ Results: collection, TotalFiltered: collection.length }) };
    }
    const body = JSON.parse(init.body);
    const result = { Id: 100 + collection.length, ...body };
    const failing = failOnce && (!options.failPath || options.failPath === path);
    if (!failing || failOnce !== 'before') collection.push(result);
    if (failing) { failOnce = false; throw new Error('Unknown network outcome'); }
    return { ok: true, json: async () => result };
  }
  const testModule = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/server/bloomerang.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, {
    module: testModule, exports: testModule.exports, process: { env }, fetch, AbortSignal, Date,
    require(name) {
      if (name === 'node:crypto') return require(name);
      if (name === '@/lib/server/supabase') return { supabaseAdmin: db };
      if (name === '@/lib/spin-pricing') return require('./helpers/spin-pricing.cjs');
      throw new Error(name);
    },
  });
  const stripe = { paymentIntents: { retrieve: async () => payment }, charges: { retrieve: async () => charge } };
  return { ...testModule.exports, run: () => testModule.exports.syncBloomerangPayment(stripe, payment.id), remote, receipts, calls, profile, payment, charge, ledger };
}

test('syncs donor contact and actual discounted payment once, without charging or acknowledging', async () => {
  const s = setup();
  s.payment.amount_received = s.ledger.amount = 4500;
  s.payment.metadata = { userId: 'user', spins: '3', pricingVersion: 'packages-v2', packageId: 'three-spins' };
  s.ledger.spins = 3;
  assert.equal((await s.run()).status, 'synced');
  assert.equal((await s.run()).status, 'synced');
  assert.equal(s.remote.donors.length, 1);
  assert.equal(s.remote.transactions.length, 1);
  const donor = s.remote.donors[0];
  assert.equal(donor.PrimaryEmail.Value, s.profile.email);
  assert.equal(donor.PrimaryPhone.Number, s.profile.phone);
  assert.equal(donor.PrimaryAddress.PostalCode, '11201');
  assert.equal(donor.EmailInterestType, 'OptedOut');
  const transaction = s.remote.transactions[0];
  assert.equal(transaction.Amount, 45);
  assert.equal(transaction.Designations[0].FundId, 10);
  assert.equal(transaction.Designations[0].CampaignId, 20);
  assert.equal(transaction.Designations[0].NonDeductibleAmount, 45);
  assert.equal(transaction.WalletItemId, undefined);
  assert.equal(transaction.Designations[0].AcknowledgementStatus, 'DoNotAcknowledge');
});

test('concurrent deliveries create one donor and one transaction; reconciliation completes retries', async () => {
  const s = setup();
  await Promise.allSettled([s.run(), s.run(), s.run()]);
  await s.run();
  assert.equal(s.remote.donors.length, 1);
  assert.equal(s.remote.transactions.length, 1);
});

test('recovers a donor accepted before a lost response without another POST', async () => {
  const s = setup({ failOnce: 'after' });
  await assert.rejects(s.run(), /Unknown network outcome/);
  assert.equal((await s.run()).status, 'synced');
  assert.equal(s.remote.donors.length, 1);
});

test('unknown write outcomes never expire into duplicate POSTs', async () => {
  const s = setup({ failOnce: 'before' });
  await assert.rejects(s.run(), /Unknown network outcome/);
  await assert.rejects(s.run(), /manual review/);
  await assert.rejects(s.run(), /manual review/);
  assert.equal(s.calls.filter(c => c.method === 'POST').length, 1);
});

test('lost transaction and refund responses reconcile using their stable remote identity', async () => {
  for (const path of ['/transaction', '/refund']) {
    const s = setup({ failOnce: 'after', failPath: path });
    if (path === '/refund') { s.charge.refunded = true; s.charge.amount_refunded = 3600; }
    await assert.rejects(s.run(), /Unknown network outcome/);
    await s.run();
    await s.run();
    assert.equal(s.remote.transactions.length, 1);
    assert.equal(s.remote.refunds.length, path === '/refund' ? 1 : 0);
  }
});

test('full refunds reconcile once and never ask Bloomerang to process money', async () => {
  const s = setup();
  await s.run();
  s.charge.refunded = true; s.charge.amount_refunded = 3600;
  assert.equal((await s.run()).status, 'refunded');
  await s.run();
  assert.equal(s.remote.refunds.length, 1);
  assert.equal(s.remote.refunds[0].RunProcessorRefund, false);
});

test('partial refunds and mismatched ledgers cannot write CRM data', async () => {
  const s = setup(); s.charge.amount_refunded = 1800;
  await assert.rejects(s.run(), /Partial Stripe refund/);
  assert.equal(s.calls.length, 0);
  s.charge.amount_refunded = 0; s.ledger.amount = 1;
  await assert.rejects(s.run(), /does not match/);
  assert.equal(s.calls.length, 0);
});

test('disabled, test and uncredited payments do not reach Bloomerang', async () => {
  for (const [options, expected] of [[{ env: { BLOOMERANG_ENABLED: 'false' } }, 'disabled'], [{ noLedger: true }, 'not_credited']]) {
    const s = setup(options); assert.equal((await s.run()).status, expected); assert.equal(s.calls.length, 0);
  }
  const s = setup(); s.payment.livemode = false;
  assert.equal((await s.run()).status, 'test_skipped'); assert.equal(s.calls.length, 0);
  await assert.rejects(setup({ env: { BLOOMERANG_FUND_ID: '' } }).run(), /must be configured/);
});

test('matches existing donors and refuses ambiguous or conflicting identities', async () => {
  const s = setup();
  s.remote.donors.push({ Id: 22, FirstName: 'Jane', LastName: 'Doe', PrimaryEmail: { Value: s.profile.email } });
  assert.equal((await s.run()).constituentId, 22);
  assert.equal(s.remote.donors.length, 1);
  for (const duplicate of [false, true]) {
    const d = setup();
    d.remote.donors.push({ Id: 22, FirstName: duplicate ? 'Jane' : 'John', LastName: 'Doe', PrimaryEmail: { Value: d.profile.email } });
    if (duplicate) d.remote.donors.push({ ...d.remote.donors[0], Id: 23 });
    await assert.rejects(d.run(), /manual review/);
    assert.equal(d.remote.transactions.length, 0);
  }
});

test('international addresses place locality in street as required by Bloomerang', () => {
  const s = setup();
  const p = s.donorPayload({ ...s.profile, country: 'Israel', city: 'Jerusalem', state: '', zip: '91000' });
  assert.match(p.PrimaryAddress.Street, /Jerusalem\n91000/);
  assert.equal(p.PrimaryAddress.City, undefined);
  assert.equal(p.PrimaryAddress.State, undefined);
});
