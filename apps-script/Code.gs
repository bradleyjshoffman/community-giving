// Community Giving: the data service behind the site, backed by the spreadsheet it's attached to.
// Families: one row per family, with the private link they use. Items: one row per request.
// Settings: what the page says and the rules it follows. Volunteers: who delivers, and where
// donors drop things off. People: first names for gift tags.
// The organizer's control panel is the site with ?admin=<admin_key>; its link is in Settings.

/**
 * Limits this script to the spreadsheet it's attached to, so Google asks for access to that one
 * file instead of all of them. It has to be opened from the sheet (Extensions > Apps Script).
 * @OnlyCurrentDoc
 */

var TABS = {
  families: { name: 'Families', headers: ['Code', 'Family name', 'Volunteer', 'Private link', 'Token', 'Active', 'Notes', 'Delivery notes'] },
  items: { name: 'Items', headers: ['ID', 'Family code', 'What', 'For', 'Link', 'Kind', 'Store', 'Amount', 'Priority', 'Status', 'Claimed by', 'Claimer contact', 'Claimed at', 'Added at', 'Notes', 'Image'] },
  settings: { name: 'Settings', headers: ['Key', 'Value', 'What it is'] },
  volunteers: { name: 'Volunteers', headers: ['Name', 'Phone or email', 'Notes', 'Private link', 'Token', 'Drop-off address'] },
  // First names for gift tags. Never sent to donors: getBoard and claimItem don't read this tab.
  people: { name: 'People', headers: ['Family code', 'Person', 'Name', 'Family token'] }
};

// Added to the Settings tab by "Set up the sheet". A missing row falls back to the value here.
var DEFAULT_SETTINGS = [
  ['site_url', '', 'The address of your site, used to build the private links. Fill this in first'],
  ['giving_open', 'Yes', 'Yes or No. No stops new claims, but everyone can still see what was claimed'],
  ['give_by', 'TBD', 'Donation deadline shown on the page. Shown only, never enforced'],
  ['request_by', 'TBD', 'Last day families should add requests. Shown only, never enforced'],
  ['organizer_name', '', 'Who people contact with questions. Shown to everyone'],
  ['organizer_contact', '', 'Phone number or email. Shown to everyone'],
  ['money_how', '', 'How to give money, e.g. "Bring cash or a check to the front office." Blank hides the "Give money" box'],
  ['money_memo', '', 'What donors should write on the check or form (optional)'],
  ['leftover', '', 'What happens to leftover money (optional)'],
  ['max_per_person', '3', 'How many requests each person can have'],
  ['gift_amounts', '20, 25, 30, 40, 50', 'Gift card amounts families can choose. Blank turns gift cards off'],
  ['currency', '$', 'Shown before gift card amounts'],
  ['link_sites', '', 'Only allow links from these sites, e.g. "amazon.com, a.co". Blank allows any site']
];

var STATUS = { open: 'Open', claimed: 'Claimed', covered: 'Covered' };
var PRIORITIES = ['Top choice', 'Would love', 'Nice to have'];

// "Child 1", "child 1" and "CHILD 1 " all count as the same person.
function personKey_(value) {
  return String(value || '').toLowerCase().replace(/^'/, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

// The page itself is hosted outside Google (see site_url in Settings) and calls doPost with
// { fn, args }. Calls carry no Google sign-in, so visitors' Google accounts never get involved.
var API = {
  getBoard: getBoard, getFamily: getFamily, addItem: addItem, removeItem: removeItem, claimItem: claimItem,
  getVolunteer: getVolunteer, getAdmin: getAdmin, assignVolunteer: assignVolunteer, addFamily: addFamily,
  addVolunteers: addVolunteers, removeVolunteer: removeVolunteer, setVolunteerAddress: setVolunteerAddress,
  clearFamilyItems: clearFamilyItems, setItemStatus: setItemStatus, setMyDropoff: setMyDropoff,
  addPerson: addPerson, renamePerson: renamePerson, removePerson: removePerson
};

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!Object.prototype.hasOwnProperty.call(API, req.fn)) throw new Error('Unknown request.');
    out = { ok: true, data: API[req.fn].apply(null, Array.isArray(req.args) ? req.args : []) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Anyone opening this script's own address gets pointed to the real site.
function doGet() {
  var site = siteUrl_();
  var html = '<p style="font-family:sans-serif;font-size:18px">This is the data service for a giving site' +
    (/^https:\/\//.test(site) ? ': <a href="' + site.replace(/"/g, '') + '" target="_top">' + site.replace(/</g, '') + '</a>' : '. It\'s working.') + '</p>';
  return HtmlService.createHtmlOutput(html)
    .setTitle('Community Giving')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Giving site')
    .addItem('1. Set up the sheet', 'setUp')
    .addItem('2. Make private links', 'makeLinks')
    .addSeparator()
    .addItem('Delete all families, requests and donor info', 'startOver')
    .addToUi();
}

// ---- Called by the page ----

function getBoard() {
  assignFamilyLinks_();
  ensureAdminLink_();
  var items = readTable_('items');
  return {
    settings: publicSettings_(),
    // Families with the fewest things covered come first, so donors see who needs help most.
    families: readyFamilies_().map(function (f, i) {
      return { label: 'Family ' + f.Code, order: i, items: itemsFor_(items, f.Code).map(itemView_) };
    }).filter(function (f) { return f.items.length; })
      .sort(function (a, b) {
        var covered = function (f) { return f.items.filter(function (it) { return it.status !== 'open'; }).length; };
        var open = function (f) { return f.items.length - covered(f); };
        return covered(a) - covered(b) || open(b) - open(a) || a.order - b.order;
      })
      .map(function (f) { delete f.order; return f; })
  };
}

function getFamily(token) {
  var family = familyByToken_(token);
  return {
    label: 'Family ' + family.Code,
    settings: publicSettings_(),
    people: peopleOf_(family).map(function (p) { return { label: p.Person, name: p.Name }; }),
    items: itemsFor_(readTable_('items'), family.Code).map(function (it) {
      var view = itemView_(it);
      view.locked = view.status !== 'open';
      delete view.status;
      return view;
    })
  };
}

// ---- People in a family ("Child 1", "Adult 2"), each with a first name for the gift tag ----

function addPerson(token, kind, name) {
  var family = familyByToken_(token);
  if (kind !== 'Child' && kind !== 'Adult') throw new Error('Choose a child or an adult.');
  name = clean_(name, 40);
  if (!name) throw new Error('Add their first name, for the gift tag.');
  ensureTab_('people');
  var label;
  withLock_(function () {
    var people = peopleOf_(family);
    if (people.length >= 25) throw new Error('That\'s as many people as the page can hold. Contact the organizer to add more.');
    var used = people.map(function (p) { return personKey_(p.Person); })
      .concat(itemsFor_(readTable_('items'), family.Code).map(function (it) { return personKey_(it.For); }));
    var n = 1;
    while (used.indexOf(personKey_(kind + ' ' + n)) >= 0) n++;
    label = kind + ' ' + n;
    appendRow_('people', { 'Family code': family.Code, 'Person': label, 'Name': name, 'Family token': family.Token });
  });
  var out = getFamily(token);
  out.added = label;
  return out;
}

function renamePerson(token, label, name) {
  var family = familyByToken_(token);
  name = clean_(name, 40);
  if (!name) throw new Error('Add their first name, for the gift tag.');
  ensureTab_('people');
  withLock_(function () {
    var row = peopleOf_(family).filter(function (p) { return personKey_(p.Person) === personKey_(label); })[0];
    if (!row) throw new Error('That person isn\'t on your page anymore. Reload the page.');
    writeCells_('people', row._row, { 'Name': name });
  });
  return getFamily(token);
}

// Takes the person's requests with them, unless something is already being taken care of.
function removePerson(token, label) {
  var family = familyByToken_(token);
  withLock_(function () {
    var theirs = itemsFor_(readTable_('items'), family.Code).filter(function (it) { return personKey_(it.For) === personKey_(label); });
    if (theirs.some(function (it) { return statusOf_(it) !== 'open'; })) {
      throw new Error('Something for ' + label + ' is already being taken care of, so they can\'t be removed. Contact the organizer if that needs to change.');
    }
    // Bottom row first, so the rows above keep their numbers.
    theirs.sort(function (a, b) { return b._row - a._row; }).forEach(function (it) { sheet_('items').deleteRow(it._row); });
    var row = peopleOf_(family).filter(function (p) { return personKey_(p.Person) === personKey_(label); })[0];
    if (row) sheet_('people').deleteRow(row._row);
  });
  return getFamily(token);
}

function people_() {
  return book_().getSheetByName(TABS.people.name) ? readTable_('people') : [];
}

// Matched on the family's token, not its letter, since a deleted family's letter can be reused.
function peopleOf_(family, people) {
  return (people || people_()).filter(function (p) { return p.Person && p['Family token'] === family.Token; });
}

// The first name behind an item's "For", for the volunteer and the organizer only.
function personName_(familyPeople, it) {
  var p = familyPeople.filter(function (x) { return personKey_(x.Person) === personKey_(it.For); })[0];
  return p ? p.Name : '';
}

function addItem(token, input) {
  var family = familyByToken_(token);
  input = input || {};
  var giftCard = input.kind === 'gift';
  var rules = publicSettings_();
  var what = clean_(input.what, 200);
  var store = clean_(input.store, 80);
  var amount = String(input.amount || '').replace(/[^0-9.]/g, '');
  var link = giftCard ? '' : normalizeLink_(input.link);
  var priority = PRIORITIES.indexOf(input.priority) < 0 ? PRIORITIES[1] : input.priority;

  if (giftCard) {
    if (!rules.giftAmounts.length) throw new Error('Gift cards aren\'t available.');
    if (!store) throw new Error('Add which store the gift card is for.');
    if (rules.giftAmounts.indexOf(amount) < 0) throw new Error('Choose how much the gift card should be.');
    what = store + ' gift card';
  } else {
    // The link is optional. If there is one, it has to be from a site in link_sites, when that's set.
    if (!what) throw new Error('Describe what it is, with things like size, color or brand.');
    if (link === null) throw new Error('That doesn\'t look like a link. Copy it from the store\'s page, or leave it blank and just describe the item.');
    if (link && !linkAllowed_(link, rules.linkSites)) throw new Error('Links need to be from ' + rules.linkSites.join(' or ') + '. Or leave it blank and just describe the item.');
  }
  var forWhom = clean_(input.forWhom, 60);
  if (!forWhom) throw new Error('Choose who it’s for.');

  withLock_(function () {
    // Up to max_per_person requests for each person, gift cards included.
    var same = readTable_('items').filter(function (it) {
      return it.ID && it['Family code'] === family.Code && personKey_(it.For) === personKey_(forWhom);
    }).length;
    if (same >= rules.maxPerPerson) {
      throw new Error('You already have ' + same + (same === 1 ? ' request for ' : ' requests for ') + forWhom + '. Remove one to add another.');
    }
    appendRow_('items', {
      'ID': 'r' + Utilities.getUuid().replace(/-/g, '').slice(0, 10),
      'Family code': family.Code,
      'What': what,
      'For': forWhom,
      'Link': link,
      'Kind': giftCard ? 'Gift card' : 'Item',
      'Store': giftCard ? store : '',
      'Amount': giftCard ? amount : '',
      'Priority': priority,
      'Status': STATUS.open,
      'Added at': new Date()
    });
  });
  return getFamily(token);
}

function removeItem(token, id) {
  var family = familyByToken_(token);
  withLock_(function () {
    var it = readTable_('items').filter(function (r) { return r.ID === id && r['Family code'] === family.Code; })[0];
    if (!it) return;
    if (statusOf_(it) !== 'open') throw new Error('Someone is already taking care of this one, so it can\'t be removed. Contact the organizer if it needs to change.');
    sheet_('items').deleteRow(it._row);
  });
  return getFamily(token);
}

function claimItem(id, name, contact) {
  name = clean_(name, 80);
  contact = clean_(contact, 120);
  if (!name || !contact) throw new Error('Add your name and a phone number or email.');
  if (!publicSettings_().givingOpen) throw new Error('Giving is closed, so new claims aren\'t being taken.');
  var family;
  withLock_(function () {
    var families = readyFamilies_();
    var codes = families.map(function (f) { return f.Code; });
    var it = readTable_('items').filter(function (r) { return r.ID === id && codes.indexOf(r['Family code']) >= 0; })[0];
    if (!it) throw new Error('That item isn\'t on the list anymore.');
    if (statusOf_(it) !== 'open') throw new Error('Someone just took this one. Could you pick another?');
    writeCells_('items', it._row, {
      'Status': STATUS.claimed,
      'Claimed by': name,
      'Claimer contact': contact,
      'Claimed at': new Date()
    });
    family = families.filter(function (f) { return f.Code === it['Family code']; })[0];
  });
  // Only the donor who just claimed something learns where to drop it off.
  var volunteer = volunteers_().filter(function (v) { return sameName_(v.Name, family.Volunteer); })[0] || {};
  return {
    board: getBoard(),
    dropoff: {
      volunteer: volunteer.Name || family.Volunteer,
      address: volunteer['Drop-off address'] || '',
      contact: volunteer['Phone or email'] || ''
    }
  };
}

// ---- Organizer control panel (?admin=<key>) ----

function getAdmin(key) {
  checkAdmin_(key);
  ensureTab_('volunteers');
  ensureColumns_('families');
  ensureColumns_('volunteers');
  assignFamilyLinks_();
  assignVolunteerLinks_();
  var items = readTable_('items');
  var people = people_();
  var families = readTable_('families').filter(function (f) { return f.Code; }).map(function (f) {
    var list = itemsFor_(items, f.Code);
    var familyPeople = peopleOf_(f, people);
    return {
      code: f.Code,
      name: f['Family name'],
      volunteer: f.Volunteer,
      link: f['Private link'],
      active: !/^(no|n|false)$/i.test(f.Active),
      // Only the organizer sees who claimed what.
      items: list.map(function (it) {
        var view = itemView_(it);
        view.personName = personName_(familyPeople, it);
        view.claimedBy = it['Claimed by'] || '';
        view.claimerContact = it['Claimer contact'] || '';
        return view;
      }),
      requests: list.length,
      open: list.filter(function (it) { return statusOf_(it) === 'open'; }).length
    };
  });
  return {
    settings: publicSettings_(),
    families: families,
    volunteers: volunteers_().map(function (v) {
      return {
        name: v.Name,
        link: v['Private link'],
        address: v['Drop-off address'] || '',
        families: families.filter(function (f) { return sameName_(f.volunteer, v.Name); }).map(function (f) { return f.code; })
      };
    })
  };
}

// A volunteer's private page (?v=<token>): the families they deliver to and what's coming for each.
function getVolunteer(token) {
  token = String(token || '');
  var volunteer = token.length >= 16 && volunteers_().filter(function (v) { return v.Token === token; })[0];
  if (!volunteer) throw new Error('This link isn\'t working. Check with whoever sent it to you.');
  var items = readTable_('items');
  var people = people_();
  return {
    name: volunteer.Name,
    address: volunteer['Drop-off address'] || '',
    contact: volunteer['Phone or email'] || '',
    settings: publicSettings_(),
    families: activeFamilies_().filter(function (f) { return sameName_(f.Volunteer, volunteer.Name); }).map(function (f) {
      var familyPeople = peopleOf_(f, people);
      return {
        label: 'Family ' + f.Code,
        name: f['Family name'],
        notes: f['Delivery notes'] || '',
        // The volunteer sees which donor is bringing something, to watch for the drop-off.
        items: itemsFor_(items, f.Code).map(function (it) {
          var view = itemView_(it);
          view.personName = personName_(familyPeople, it);
          if (view.status === 'claimed') {
            view.claimedBy = it['Claimed by'] || '';
            view.claimerContact = it['Claimer contact'] || '';
          }
          return view;
        })
      };
    })
  };
}

// A volunteer sets where donors drop things off, from their own page.
function setMyDropoff(token, address, contact) {
  token = String(token || '');
  var volunteer = token.length >= 16 && volunteers_().filter(function (v) { return v.Token === token; })[0];
  if (!volunteer) throw new Error('This link isn\'t working. Check with whoever sent it to you.');
  ensureColumns_('volunteers');
  withLock_(function () {
    writeCells_('volunteers', volunteer._row, {
      'Drop-off address': clean_(address, 200),
      'Phone or email': clean_(contact, 120)
    });
  });
  return getVolunteer(token);
}

function assignVolunteer(key, code, name) {
  checkAdmin_(key);
  name = clean_(name, 80);
  withLock_(function () {
    var family = readTable_('families').filter(function (f) { return f.Code && f.Code === code; })[0];
    if (!family) throw new Error('That family isn\'t in the sheet anymore. Reload the page.');
    var known = !name || sameName_(name, family.Volunteer) || volunteers_().some(function (v) { return sameName_(v.Name, name); });
    if (!known) throw new Error('Add ' + name + ' as a volunteer first.');
    writeCells_('families', family._row, { 'Volunteer': name });
  });
  return getAdmin(key);
}

function addFamily(key, name, volunteer) {
  checkAdmin_(key);
  name = clean_(name, 100);
  volunteer = clean_(volunteer, 80);
  if (!name) throw new Error('Add the family\'s name.');
  withLock_(function () {
    appendRow_('families', { 'Family name': name, 'Volunteer': volunteer });
  });
  return getAdmin(key);
}

// One name per line (or separated by commas). Names already on the list are skipped.
function addVolunteers(key, text) {
  checkAdmin_(key);
  ensureTab_('volunteers');
  var names = String(text || '').split(/[\n,]+/).map(function (n) { return clean_(n, 80); }).filter(String);
  if (!names.length) throw new Error('Type at least one name.');
  withLock_(function () {
    var have = volunteers_().map(function (v) { return v.Name; });
    names.forEach(function (n) {
      if (have.some(function (x) { return sameName_(x, n); })) return;
      appendRow_('volunteers', { 'Name': n });
      have.push(n);
    });
  });
  return getAdmin(key);
}

// 'covered' marks a request bought with the fund. 'open' puts it back on the list for donors,
// clearing any donor who had claimed it.
function setItemStatus(key, id, status) {
  checkAdmin_(key);
  if (status !== 'open' && status !== 'covered') throw new Error('Unknown status.');
  withLock_(function () {
    var it = readTable_('items').filter(function (r) { return r.ID && r.ID === id; })[0];
    if (!it) throw new Error('That request isn\'t on the list anymore. Reload the page.');
    var fields = { 'Status': STATUS[status] };
    if (status === 'open') {
      fields['Claimed by'] = '';
      fields['Claimer contact'] = '';
      fields['Claimed at'] = '';
    }
    writeCells_('items', it._row, fields);
  });
  return getAdmin(key);
}

// Removes every request on one family's list. The family and their link stay.
function clearFamilyItems(key, code) {
  checkAdmin_(key);
  withLock_(function () {
    var rows = readTable_('items').filter(function (it) { return it['Family code'] === code; });
    var sheet = sheet_('items');
    rows.reverse().forEach(function (it) { sheet.deleteRow(it._row); });
  });
  return getAdmin(key);
}

function setVolunteerAddress(key, name, address) {
  checkAdmin_(key);
  ensureColumns_('volunteers');
  address = clean_(address, 200);
  withLock_(function () {
    var row = volunteers_().filter(function (v) { return sameName_(v.Name, name); })[0];
    if (!row) throw new Error('That volunteer isn\'t on the list anymore. Reload the page.');
    writeCells_('volunteers', row._row, { 'Drop-off address': address });
  });
  return getAdmin(key);
}

function removeVolunteer(key, name) {
  checkAdmin_(key);
  withLock_(function () {
    if (readTable_('families').some(function (f) { return sameName_(f.Volunteer, name); })) {
      throw new Error('Move ' + name + '\'s families to someone else first.');
    }
    var row = volunteers_().filter(function (v) { return sameName_(v.Name, name); })[0];
    if (row) sheet_('volunteers').deleteRow(row._row);
  });
  return getAdmin(key);
}

// ---- Spreadsheet menu ----

function setUp() {
  Object.keys(TABS).forEach(ensureTab_);

  var have = readTable_('settings').map(function (r) { return r.Key; });
  var settings = sheet_('settings');
  DEFAULT_SETTINGS.forEach(function (row) {
    if (have.indexOf(row[0]) < 0) settings.appendRow(row);
  });
  // Plain text, so a deadline like "June 1" stays exactly as it's typed. Set after the rows are
  // added, since adding a row can bring back automatic formatting.
  settings.getRange(2, 1, settings.getMaxRows() - 1, 3).setNumberFormat('@').setHorizontalAlignment('left');
  settings.setColumnWidth(1, 150).setColumnWidth(2, 320).setColumnWidth(3, 520);

  var items = sheet_('items');
  var statusCol = headersOf_(items).indexOf('Status') + 1;
  if (statusCol) {
    items.getRange(2, statusCol, items.getMaxRows() - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireValueInList([STATUS.open, STATUS.claimed, STATUS.covered], true)
        .build());
  }
}

function makeLinks() {
  var base = siteUrl_();
  if (!base) {
    notify_('First put your site\'s address in the Settings tab, next to site_url.');
    return;
  }
  assignFamilyLinks_();
  assignVolunteerLinks_();
  ensureAdminLink_();
  notify_('Your control panel link is in the Settings tab, next to admin_link. Open it to add families and volunteers. ' +
    'Everyone\'s private links are there and in the Private link columns. Send each person only their own.');
}

// Clears out private information once a season is over. Settings, volunteers and their links stay.
// Old family links stop working, and new families start again at letter A.
function startOver() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert('Delete everything?',
    'This deletes every family, every first name, every request, and every donor\'s name and contact. ' +
    'Volunteers and settings stay. It can\'t be undone from here, though File > Version history keeps older copies.',
    ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;
  clearSeason_();
  notify_('Done. Families, first names, requests and donor info are gone.');
}

function clearSeason_() {
  withLock_(function () {
    ['items', 'families', 'people'].forEach(function (k) {
      var sheet = book_().getSheetByName(TABS[k].name);
      if (!sheet) return;
      var last = sheet.getLastRow();
      if (last > 1) sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).clearContent();
    });
  });
}

// Gives every named family a letter, a token and a private link. Runs whenever the public
// page loads, so a family added to the sheet gets a link the next time anyone opens the site.
function assignFamilyLinks_() {
  var base = siteUrl_();
  if (!base) return;
  // Also rebuilds links made for an older site address.
  var needed = function (f) { return f['Family name'] && (!f.Code || !f.Token || f['Private link'] !== base + '?f=' + f.Token); };
  if (!readTable_('families').some(needed)) return;
  withLock_(function () {
    var rows = readTable_('families');
    var used = rows.map(function (f) { return f.Code; }).filter(String);
    rows.filter(needed).forEach(function (f) {
      var fields = {};
      if (!f.Code) {
        fields.Code = nextCode_(used);
        used.push(fields.Code);
      }
      var token = f.Token || Utilities.getUuid().replace(/-/g, '');
      fields.Token = token;
      fields['Private link'] = base + '?f=' + token;
      writeCells_('families', f._row, fields);
    });
  });
}

// ---- Helpers ----

// Makes a secret key for the control panel the first time the site loads, and puts the
// panel's link in Settings. Clear admin_key and reload the site to make a new link.
function ensureAdminLink_() {
  var base = siteUrl_();
  if (!base) return;
  var ready = function () {
    var s = settings_();
    return s.admin_key && s.admin_link === base + '?admin=' + s.admin_key;
  };
  if (ready()) return;
  withLock_(function () {
    if (ready()) return;
    var rows = readTable_('settings');
    var find = function (k) { return rows.filter(function (r) { return r.Key === k; })[0]; };
    var keyRow = find('admin_key');
    var linkRow = find('admin_link');
    var key = (keyRow && keyRow.Value) || (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40);
    var link = base + '?admin=' + key;
    if (keyRow) writeCells_('settings', keyRow._row, { 'Value': key });
    else appendRow_('settings', { 'Key': 'admin_key', 'Value': key, 'What it is': 'Secret for the control panel. Clear it and reload the site to make a new link.' });
    if (linkRow) writeCells_('settings', linkRow._row, { 'Value': link });
    else appendRow_('settings', { 'Key': 'admin_link', 'Value': link, 'What it is': 'Your control panel, for assigning volunteers. Keep it to yourself.' });
  });
}

// Gives every volunteer a private link to their page.
function assignVolunteerLinks_() {
  if (!book_().getSheetByName(TABS.volunteers.name)) return;
  var base = siteUrl_();
  if (!base) return;
  var needed = function (v) { return v.Name && (!v.Token || v['Private link'] !== base + '?v=' + v.Token); };
  if (!readTable_('volunteers').some(needed)) return;
  ensureColumns_('volunteers');
  withLock_(function () {
    readTable_('volunteers').filter(needed).forEach(function (v) {
      var token = v.Token || Utilities.getUuid().replace(/-/g, '');
      writeCells_('volunteers', v._row, { 'Token': token, 'Private link': base + '?v=' + token });
    });
  });
}

// Adds any header the code expects but the tab doesn't have yet, at the end of row 1.
function ensureColumns_(key) {
  var sheet = sheet_(key);
  var have = headersOf_(sheet);
  var missing = TABS[key].headers.filter(function (h) { return have.indexOf(h) < 0; });
  if (!missing.length) return;
  var start = sheet.getLastColumn() + 1;
  var short = start + missing.length - 1 - sheet.getMaxColumns();
  if (short > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), short);
  sheet.getRange(1, start, 1, missing.length).setValues([missing]).setFontWeight('bold');
}

function checkAdmin_(key) {
  var real = settings_().admin_key || '';
  if (real.length < 16 || String(key || '') !== real) throw new Error('This link isn\'t working.');
}

// Creates a tab with its header row if it's missing. A new Volunteers tab also gives the
// Families tab's Volunteer column a dropdown of the names on it.
function ensureTab_(key) {
  var ss = book_();
  var tab = TABS[key];
  var sheet = ss.getSheetByName(tab.name) || ss.insertSheet(tab.name);
  if (sheet.getLastRow() > 0) return sheet;
  sheet.appendRow(tab.headers);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, tab.headers.length).setFontWeight('bold');
  // Plain text, so a name like "June 1" isn't turned into a date.
  if (key === 'people') sheet.getRange(2, 1, sheet.getMaxRows() - 1, tab.headers.length).setNumberFormat('@');
  if (key === 'volunteers') {
    var families = ss.getSheetByName(TABS.families.name);
    var col = families ? headersOf_(families).indexOf('Volunteer') + 1 : 0;
    if (col) {
      families.getRange(2, col, families.getMaxRows() - 1, 1).setDataValidation(
        SpreadsheetApp.newDataValidation()
          .requireValueInRange(sheet.getRange('A2:A'), true)
          .setAllowInvalid(true)
          .build());
    }
  }
  return sheet;
}

function volunteers_() {
  return readTable_('volunteers').filter(function (v) { return v.Name; });
}

function sameName_(a, b) {
  return !!a && String(a).trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

function book_() {
  return SpreadsheetApp.getActive();
}

// The site's address, always ending in / or .html so ?f= and friends can be added to it.
function siteUrl_() {
  var url = (settings_().site_url || '').replace(/[?#].*$/, '');
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  return /(\/|\.html?)$/i.test(url) ? url : url + '/';
}

// A pop-up when run from the sheet's menu, the execution log when run from the script editor.
function notify_(text) {
  try {
    SpreadsheetApp.getUi().alert(text);
  } catch (err) {
    Logger.log(text);
  }
}

function sheet_(key) {
  var sheet = book_().getSheetByName(TABS[key].name);
  if (!sheet) throw new Error('The site isn\'t set up yet.');
  return sheet;
}

function headersOf_(sheet) {
  return sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0].map(String);
}

// Rows as objects keyed by the header row, so columns can be moved around in the sheet.
function readTable_(key) {
  var values = sheet_(key).getDataRange().getDisplayValues();
  var headers = values.shift() || [];
  return values.map(function (v, i) {
    var row = { _row: i + 2 };
    headers.forEach(function (h, j) { row[h] = String(v[j]).trim(); });
    return row;
  });
}

function writeCells_(key, rowNumber, fields) {
  var sheet = sheet_(key);
  var headers = headersOf_(sheet);
  Object.keys(fields).forEach(function (h) {
    var col = headers.indexOf(h) + 1;
    if (col) sheet.getRange(rowNumber, col).setValue(fields[h]);
  });
}

function appendRow_(key, fields) {
  var sheet = sheet_(key);
  sheet.appendRow(headersOf_(sheet).map(function (h) { return h in fields ? fields[h] : ''; }));
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function settings_() {
  var out = {};
  DEFAULT_SETTINGS.forEach(function (row) { out[row[0]] = row[1]; });
  readTable_('settings').forEach(function (r) { if (r.Key) out[r.Key] = r.Value; });
  return out;
}

function list_(text) {
  return String(text || '').split(',').map(function (x) { return x.trim(); }).filter(String);
}

// Only what the page shows. The admin key and links stay in the sheet.
function publicSettings_() {
  var s = settings_();
  return {
    givingOpen: !/^(no|n|false|closed)$/i.test(s.giving_open),
    giveBy: s.give_by || '',
    requestBy: s.request_by || '',
    organizerName: s.organizer_name || '',
    organizerContact: s.organizer_contact || '',
    moneyHow: s.money_how || '',
    moneyMemo: s.money_memo || '',
    leftover: s.leftover || '',
    maxPerPerson: Math.max(1, parseInt(s.max_per_person, 10) || 3),
    giftAmounts: list_(s.gift_amounts).map(function (a) { return a.replace(/[^0-9.]/g, ''); }).filter(String),
    currency: s.currency || '',
    linkSites: list_(s.link_sites).map(function (x) { return x.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''); })
  };
}

function activeFamilies_() {
  return readTable_('families').filter(function (f) {
    return f.Code && f.Token && !/^(no|n|false)$/i.test(f.Active);
  });
}

// Families donors can see: active and assigned to a volunteer, whose home is the drop-off spot.
function readyFamilies_() {
  return activeFamilies_().filter(function (f) { return f.Volunteer; });
}

function familyByToken_(token) {
  token = String(token || '');
  var family = token.length >= 16 && activeFamilies_().filter(function (f) { return f.Token === token; })[0];
  if (!family) throw new Error('This link isn\'t working. Check with whoever sent it to you.');
  return family;
}

function itemsFor_(items, code) {
  return items
    .filter(function (it) { return it.ID && it['Family code'] === code; })
    .sort(function (a, b) { return priorityRank_(a.Priority) - priorityRank_(b.Priority) || a._row - b._row; });
}

function priorityRank_(priority) {
  var i = PRIORITIES.indexOf(priority);
  return i < 0 ? PRIORITIES.length : i;
}

function statusOf_(it) {
  if (it.Status === STATUS.claimed) return 'claimed';
  if (it.Status === STATUS.covered) return 'covered';
  return 'open';
}

// What the page may see of an item: never who claimed it or how to reach them.
function itemView_(it) {
  return {
    id: it.ID,
    what: it.What,
    forWhom: it.For,
    link: /^https?:\/\//i.test(it.Link) ? it.Link : '',
    giftCard: it.Kind === 'Gift card',
    store: it.Store,
    amount: it.Amount,
    priority: it.Priority,
    status: statusOf_(it),
    image: IMAGE_URL.test(it.Image || '') ? it.Image : ''
  };
}

// Pictures: an item shows one if you paste a picture's https address in the Items tab's Image column.
var IMAGE_URL = /^https:\/\/[^\s"'<>]+$/i;

// Accepts what share buttons copy ("Check out this item: https://...") and bare
// addresses like example.com/..., returning '' for blank and null for anything else.
function normalizeLink_(value) {
  var text = String(value || '').trim();
  if (!text) return '';
  var found = text.match(/https?:\/\/[^\s"'<>]+/i);
  if (found) return found[0].slice(0, 2000);
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text)) return ('https://' + text).slice(0, 2000);
  return null;
}

function linkAllowed_(url, sites) {
  if (!sites.length) return true;
  var host = ((String(url).match(/^https?:\/\/([^\/?#:]+)/i) || [])[1] || '').toLowerCase();
  return sites.some(function (s) { return host === s || host.slice(-s.length - 1) === '.' + s; });
}

// Trims and shortens what people type, and keeps the sheet from reading it as a formula.
function clean_(value, max) {
  var s = String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// A, B, ... Z, AA, AB, ...
function nextCode_(used) {
  for (var n = 0; ; n++) {
    var code = '';
    var i = n;
    do {
      code = String.fromCharCode(65 + (i % 26)) + code;
      i = Math.floor(i / 26) - 1;
    } while (i >= 0);
    if (used.indexOf(code) < 0) return code;
  }
}
