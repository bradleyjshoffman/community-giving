// Runs the real Code.gs with the spreadsheet swapped for in-memory tables. Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8');
const T1 = 'a'.repeat(32), T2 = 'b'.repeat(32), V1 = 'c'.repeat(32), V2 = 'd'.repeat(32), ADMIN = 'e'.repeat(40);
const SITE = 'https://example.org/giving/';

const fakes = `
function readTable_(k) { return (db[k] || []).map(function (r, i) { var o = Object.assign({}, r); o._row = i + 2; return o; }); }
function appendRow_(k, f) { db[k].push(Object.assign({}, f)); }
function writeCells_(k, row, f) { Object.assign(db[k][row - 2], f); }
function sheet_(k) { return { deleteRow: function (r) { db[k].splice(r - 2, 1); } }; }
function ensureTab_(k) { db[k] = db[k] || []; }
function ensureColumns_() {}
function withLock_(fn) { return fn(); }
function book_() { return { getSheetByName: function (n) {
  var k = Object.keys(TABS).filter(function (x) { return TABS[x].name === n; })[0];
  return db[k] ? { getLastRow: function () { return db[k].length + 1; }, getLastColumn: function () { return 1; },
    getRange: function () { return { clearContent: function () { db[k] = []; } }; } } : null;
} }; }
return { api: API, clearSeason: clearSeason_, siteUrl: siteUrl_, doPost: doPost };`;

function setup(settings) {
  const s = Object.assign({ site_url: SITE, admin_key: ADMIN, admin_link: SITE + '?admin=' + ADMIN }, settings);
  const db = {
    families: [
      { Code: 'A', 'Family name': 'Fam One', Volunteer: 'Vol One', Token: T1, 'Private link': SITE + '?f=' + T1, Active: '' },
      { Code: 'B', 'Family name': 'Fam Two', Volunteer: 'Vol Two', Token: T2, 'Private link': SITE + '?f=' + T2, Active: '' }],
    items: [], people: null,
    settings: Object.keys(s).map(k => ({ Key: k, Value: s[k] })),
    volunteers: [
      { Name: 'Vol One', 'Phone or email': '555-0100', 'Drop-off address': '1 Example St', Token: V1, 'Private link': SITE + '?v=' + V1 },
      { Name: 'Vol Two', Token: V2, 'Private link': SITE + '?v=' + V2 }]
  };
  let uid = 0;
  const content = { createTextOutput: t => ({ setMimeType: () => t }), MimeType: {} };
  const out = new Function('db', 'Utilities', 'ContentService', src + fakes)(
    db, { getUuid: () => String(++uid).padStart(8, '0') + 'f'.repeat(24) }, content);
  return Object.assign(out, { db });
}
const item = (forWhom, extra) => Object.assign({ kind: 'item', what: 'Boots', link: '', forWhom, priority: 'Top choice' }, extra);
const gift = (amount) => ({ kind: 'gift', store: 'Any Store', amount, forWhom: 'Child 1' });
const has = (o, text) => JSON.stringify(o).includes(text);

test('people are numbered per family, and need a first name', () => {
  const { api } = setup();
  assert.equal(api.addPerson(T1, 'Child', 'Zebediah').added, 'Child 1');
  assert.equal(api.addPerson(T1, 'Child', 'Second').added, 'Child 2');
  assert.equal(api.addPerson(T1, 'Adult', 'Quillon').added, 'Adult 1');
  assert.equal(api.addPerson(T2, 'Child', 'Xanthippe').added, 'Child 1');
  assert.throws(() => api.addPerson(T1, 'Child', '  '), /first name/);
  assert.throws(() => api.addPerson(T1, 'Dog', 'Rex'), /child or an adult/);
});

test('private details only reach the people who need them', () => {
  const { api } = setup();
  api.addPerson(T1, 'Child', 'Zebediah');
  api.addPerson(T2, 'Child', 'Xanthippe');
  api.addItem(T1, item('Child 1'));
  api.addItem(T2, item('Child 1'));
  const claim = api.claimItem(api.getBoard().families[0].items[0].id, 'Donna Donor', '555-0199');
  for (const secret of ['Zebediah', 'Xanthippe', 'Fam One', 'Fam Two', 'Donna Donor', '555-0199', ADMIN, T1, T2, V1, V2]) {
    assert.ok(!has(api.getBoard(), secret), 'board leaks ' + secret);
    assert.ok(!has(claim, secret), 'claim leaks ' + secret);
  }
  assert.ok(!has(api.getBoard(), '1 Example St'), 'drop-off address is only shown after a claim');
  assert.equal(claim.dropoff.address, '1 Example St');
  assert.ok(has(api.getVolunteer(V1), 'Zebediah') && !has(api.getVolunteer(V1), 'Xanthippe'));
  assert.ok(!has(api.getVolunteer(V2), 'Zebediah') && !has(api.getFamily(T2), 'Zebediah'));
  assert.ok(!has(api.getFamily(T1), 'Donna Donor'), 'families never see who gave');
  assert.ok(has(api.getAdmin(ADMIN), 'Donna Donor'));
  assert.equal(api.getAdmin(ADMIN).settings.currency, '$');
});

test('wrong links are refused', () => {
  const { api, doPost } = setup();
  assert.throws(() => api.getFamily('nope'), /isn't working/);
  assert.throws(() => api.getVolunteer(''), /isn't working/);
  assert.throws(() => api.getAdmin('x'.repeat(40)), /isn't working/);
  const post = body => JSON.parse(doPost({ postData: { contents: JSON.stringify(body) } }));
  assert.equal(post({ fn: 'clearSeason_', args: [] }).ok, false);
  assert.equal(post({ fn: 'getBoard', args: [] }).ok, true);
});

test('an item can only be claimed once, and reopening clears the donor', () => {
  const { api, db } = setup();
  api.addItem(T1, item('Child 1'));
  const id = db.items[0].ID;
  api.claimItem(id, 'Donor', '555');
  assert.throws(() => api.claimItem(id, 'Late', '556'), /just took/);
  assert.throws(() => api.removeItem(T1, id), /taking care of/);
  api.setItemStatus(ADMIN, id, 'open');
  assert.equal(db.items[0]['Claimed by'], '');
});

test('closing giving stops claims but keeps everything visible', () => {
  const { api, db } = setup({ giving_open: 'No' });
  api.addItem(T1, item('Child 1'));
  assert.throws(() => api.claimItem(db.items[0].ID, 'Donor', '555'), /closed/);
  assert.equal(api.getBoard().settings.givingOpen, false);
  assert.equal(api.getBoard().families.length, 1);
});

test('request limits follow the settings', () => {
  let { api } = setup();
  for (let i = 0; i < 3; i++) api.addItem(T1, item('Child 1'));
  assert.throws(() => api.addItem(T1, item('child 1')), /already have 3/);
  api = setup({ max_per_person: '1' }).api;
  api.addItem(T1, item('Child 1'));
  assert.throws(() => api.addItem(T1, item('Child 1')), /already have 1 request for/);
});

test('gift card amounts follow the settings, and blank turns them off', () => {
  let { api, db } = setup();
  api.addItem(T1, gift('25'));
  assert.equal(db.items[0].Amount, '25');
  assert.throws(() => api.addItem(T1, gift('500')), /how much/);
  setup({ gift_amounts: '10, 500' }).api.addItem(T1, gift('500'));
  assert.throws(() => setup({ gift_amounts: '' }).api.addItem(T1, gift('25')), /aren't available/);
});

test('links can be limited to certain sites', () => {
  const any = setup().api;
  any.addItem(T1, item('Child 1', { link: 'Look at this: https://shop.example.com/x' }));
  assert.throws(() => any.addItem(T1, item('Child 1', { link: 'not a link' })), /doesn't look like a link/);
  const only = setup({ link_sites: 'https://www.Example.com, short.example' }).api;
  only.addItem(T1, item('Child 1', { link: 'https://www.example.com/a' }));
  only.addItem(T1, item('Child 1', { link: 'https://short.example/b' }));
  for (const link of ['https://notexample.com/', 'https://example.com.evil.test/', 'https://evil.test/?example.com']) {
    assert.throws(() => only.addItem(T1, item('Child 1', { link })), /need to be from example.com or short.example/);
  }
});

test('removing a person takes only their own open requests', () => {
  const { api, db } = setup();
  api.addPerson(T1, 'Child', 'One');
  api.addPerson(T1, 'Child', 'Two');
  api.addPerson(T2, 'Child', 'Other');
  [[T1, 'Child 1'], [T1, 'Child 1'], [T1, 'Child 2'], [T2, 'Child 1']].forEach(([t, who]) => api.addItem(t, item(who)));
  db.items[1].Status = 'Claimed';
  assert.throws(() => api.removePerson(T1, 'Child 1'), /taken care of/);
  assert.equal(db.items.length, 4);
  db.items[1].Status = 'Open';
  api.removePerson(T1, 'Child 1');
  assert.deepEqual(db.items.map(i => i['Family code'] + i.For), ['AChild 2', 'BChild 1']);
  assert.equal(db.people.length, 2);
});

test('new families and volunteers get links built from site_url', () => {
  const { api } = setup({ site_url: 'example.org/giving' });
  api.addVolunteers(ADMIN, 'Vol Three');
  const out = api.addFamily(ADMIN, 'Fam Three', 'Vol Three');
  assert.equal(out.families[2].code, 'C');
  assert.ok(out.families.every(f => f.link.startsWith(SITE + '?f=')));
  assert.ok(out.volunteers.every(v => v.link.startsWith(SITE + '?v=')));
});

test('ending a season clears families, names, requests and donors', () => {
  const { api, db, clearSeason } = setup();
  api.addPerson(T1, 'Child', 'One');
  api.addItem(T1, item('Child 1'));
  clearSeason();
  assert.deepEqual([db.families, db.people, db.items], [[], [], []]);
  assert.equal(db.volunteers.length, 2);
});

test('typed text cannot become a spreadsheet formula', () => {
  const { api, db } = setup();
  api.addItem(T1, item('Child 1', { what: '=IMPORTXML("x")' }));
  assert.equal(db.items[0].What[0], "'");
});
