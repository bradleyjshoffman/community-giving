// Made-up data for trying the site without a Google Sheet. Used when config.js has no apiUrl, or with ?demo=1.
// Stands in for Code.gs in the browser. Nothing is saved, and changes reset on reload.
(function () {
  var settings = {
    givingOpen: true, giveBy: 'the 15th', requestBy: 'the 5th',
    organizerName: 'Sample Organizer', organizerContact: 'organizer@example.com',
    moneyHow: 'Bring cash or a check to the front office.', moneyMemo: 'Community Giving', leftover: '',
    maxPerPerson: 3, giftAmounts: ['20', '25', '30', '40', '50'], currency: '$', linkSites: []
  };
  var families = [
    { code: 'A', token: 'demo-family-a-0000', name: 'Sample family one', volunteer: 'Alex Sample', active: true, notes: 'Phone: 555-0101 (made up)' },
    { code: 'B', token: 'demo-family-b-0000', name: 'Sample family two', volunteer: 'Jordan Example', active: true }
  ];
  var volunteers = ['Alex Sample', 'Jordan Example', 'Casey Placeholder'];
  var addresses = { 'Alex Sample': '123 Sample Street (made up)' };
  var contacts = { 'Alex Sample': '555-0100' };
  var people = [
    { family: 'A', label: 'Child 1', name: 'Robin' }, { family: 'A', label: 'Adult 1', name: 'Morgan' },
    { family: 'B', label: 'Child 1', name: 'Riley' }, { family: 'B', label: 'Adult 1', name: 'Taylor' }
  ];
  function pkey(v) { return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function personName(code, it) { var p = people.filter(function (x) { return x.family === code && pkey(x.label) === pkey(it.forWhom); })[0]; return p ? p.name : ''; }
  var ADMIN = 'demo-admin-key-0000';
  var SITE = 'https://example.com/';
  var items = [
    { id: 'r1', family: 'A', what: 'Building blocks set', forWhom: 'Child 1', link: 'https://example.com/', priority: 'Top choice', status: 'open' },
    { id: 'r2', family: 'A', what: 'Winter coat, size 8, blue', forWhom: 'Child 1', link: '', priority: 'Top choice', status: 'claimed' },
    { id: 'r3', family: 'A', what: 'Grocery store gift card', forWhom: 'Adult 1', link: '', giftCard: true, store: 'Grocery store', amount: '50', priority: 'Would love', status: 'open' },
    { id: 'r4', family: 'B', what: 'Over-ear headphones', forWhom: 'Child 1', link: 'https://example.com/', priority: 'Top choice', status: 'covered' },
    { id: 'r5', family: 'B', what: 'Warm blankets (2)', forWhom: 'Adult 1', link: '', priority: 'Nice to have', status: 'open' }
  ];
  var rank = ['Top choice', 'Would love', 'Nice to have'];
  var nextId = 6;

  function view(it) {
    return { id: it.id, what: it.what, forWhom: it.forWhom, link: it.link, giftCard: !!it.giftCard, store: it.store || '', amount: it.amount || '', priority: it.priority, status: it.status, image: it.image || '' };
  }
  function itemsFor(code) {
    return items.filter(function (it) { return it.family === code; })
      .sort(function (a, b) { return rank.indexOf(a.priority) - rank.indexOf(b.priority); });
  }
  // Same rules as normalizeLink_ in Code.gs.
  function normalizeLink(value) {
    var text = String(value || '').trim();
    if (!text) return '';
    var found = text.match(/https?:\/\/[^\s"'<>]+/i);
    if (found) return found[0];
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text)) return 'https://' + text;
    return null;
  }
  function volunteerToken(name) { return 'demo-volunteer-' + name.toLowerCase().replace(/[^a-z]+/g, '-'); }
  function same(a, b) { return !!a && a.toLowerCase() === String(b || '').toLowerCase(); }
  function admin(key) { if (key !== ADMIN) throw new Error("This link isn't working."); }
  function nextCode() { return String.fromCharCode(65 + families.length); }

  function family(token) {
    var f = families.filter(function (x) { return x.token === token; })[0];
    if (!f) throw new Error('This link isn\'t working. Check with whoever sent it to you.');
    return f;
  }

  var api = {
    getBoard: function () {
      return {
        settings: settings,
        families: families.filter(function (f) { return f.volunteer; })
          .map(function (f, i) { return { label: 'Family ' + f.code, order: i, items: itemsFor(f.code).map(view) }; })
          .filter(function (f) { return f.items.length; })
          // Same order as getBoard in Code.gs: fewest covered first.
          .sort(function (a, b) {
            var covered = function (f) { return f.items.filter(function (it) { return it.status !== 'open'; }).length; };
            return covered(a) - covered(b) || (b.items.length - covered(b)) - (a.items.length - covered(a)) || a.order - b.order;
          })
      };
    },
    getFamily: function (token) {
      var f = family(token);
      return {
        label: 'Family ' + f.code, settings: settings,
        people: people.filter(function (p) { return p.family === f.code; }).map(function (p) { return { label: p.label, name: p.name }; }),
        items: itemsFor(f.code).map(function (it) { var v = view(it); v.locked = v.status !== 'open'; delete v.status; return v; })
      };
    },
    addPerson: function (token, kind, name) {
      var f = family(token);
      if (!String(name || '').trim()) throw new Error('Add their first name, for the gift tag.');
      var used = people.filter(function (p) { return p.family === f.code; }).map(function (p) { return pkey(p.label); })
        .concat(itemsFor(f.code).map(function (it) { return pkey(it.forWhom); }));
      var n = 1;
      while (used.indexOf(pkey(kind + ' ' + n)) >= 0) n++;
      people.push({ family: f.code, label: kind + ' ' + n, name: String(name || '').trim() });
      var out = api.getFamily(token);
      out.added = kind + ' ' + n;
      return out;
    },
    renamePerson: function (token, label, name) {
      var f = family(token);
      if (!String(name || '').trim()) throw new Error('Add their first name, for the gift tag.');
      var p = people.filter(function (x) { return x.family === f.code && pkey(x.label) === pkey(label); })[0];
      if (!p) throw new Error("That person isn't on your page anymore. Reload the page.");
      p.name = String(name || '').trim();
      return api.getFamily(token);
    },
    removePerson: function (token, label) {
      var f = family(token);
      var theirs = itemsFor(f.code).filter(function (it) { return pkey(it.forWhom) === pkey(label); });
      if (theirs.some(function (it) { return it.status !== 'open'; })) throw new Error('Something for ' + label + " is already being taken care of, so they can't be removed. Contact the organizer if that needs to change.");
      items = items.filter(function (it) { return theirs.indexOf(it) < 0; });
      people = people.filter(function (x) { return !(x.family === f.code && pkey(x.label) === pkey(label)); });
      return api.getFamily(token);
    },
    addItem: function (token, input) {
      var f = family(token);
      var gift = input.kind === 'gift';
      if (gift && !input.store.trim()) throw new Error('Add which store the gift card is for.');
      var who = String(input.forWhom || '').trim();
      var key = function (v) { return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
      if (!who) throw new Error('Choose who it’s for.');
      if (items.filter(function (it) { return it.family === f.code && key(it.forWhom) === key(who); }).length >= settings.maxPerPerson) {
        throw new Error('You already have ' + settings.maxPerPerson + ' requests for ' + who + '. Remove one to add another.');
      }
      if (gift && settings.giftAmounts.indexOf(String(input.amount)) < 0) throw new Error('Choose how much the gift card should be.');
      var link = gift ? '' : normalizeLink(input.link);
      if (link === null) throw new Error('That doesn\'t look like a link. Copy it from the store\'s page, or leave it blank and just describe the item.');
      if (!gift && !input.what.trim()) throw new Error('Describe what it is, with things like size, color or brand.');
      items.push({
        id: 'r' + nextId++, family: f.code, what: gift ? input.store.trim() + ' gift card' : input.what.trim(),
        forWhom: input.forWhom.trim(), link: link, giftCard: gift, store: input.store.trim(),
        amount: String(input.amount || '').replace(/[^0-9.]/g, ''), priority: input.priority, status: 'open'
      });
      return api.getFamily(token);
    },
    removeItem: function (token, id) {
      var f = family(token);
      var it = items.filter(function (x) { return x.id === id && x.family === f.code; })[0];
      if (it && it.status !== 'open') throw new Error('Someone is already taking care of this one, so it can\'t be removed.');
      items = items.filter(function (x) { return x !== it; });
      return api.getFamily(token);
    },
    getAdmin: function (key) {
      admin(key);
      var fams = families.map(function (f) {
        var list = itemsFor(f.code);
        return {
          code: f.code, name: f.name, volunteer: f.volunteer, active: f.active,
          items: list.map(function (it) { var v = view(it); v.personName = personName(f.code, it); v.claimedBy = it.claimedBy || ''; v.claimerContact = it.claimerContact || ''; return v; }),
          link: SITE + '?f=' + f.token,
          requests: list.length, open: list.filter(function (it) { return it.status === 'open'; }).length
        };
      });
      return {
        settings: settings, families: fams,
        volunteers: volunteers.map(function (n) {
          return { name: n, address: addresses[n] || '', link: SITE + '?v=' + volunteerToken(n), families: fams.filter(function (f) { return same(f.volunteer, n); }).map(function (f) { return f.code; }) };
        })
      };
    },
    getVolunteer: function (token) {
      var name = volunteers.filter(function (n) { return volunteerToken(n) === token; })[0];
      if (!name) throw new Error('This link isn\'t working. Check with whoever sent it to you.');
      return {
        name: name, settings: settings, address: addresses[name] || '', contact: contacts[name] || '',
        families: families.filter(function (f) { return f.active && same(f.volunteer, name); }).map(function (f) {
          return {
            label: 'Family ' + f.code, name: f.name, notes: f.notes || '',
            items: itemsFor(f.code).map(function (it) {
              var v = view(it);
              v.personName = personName(f.code, it);
              if (v.status === 'claimed') { v.claimedBy = it.claimedBy || 'Sample donor'; v.claimerContact = it.claimerContact || 'sample@example.com'; }
              return v;
            })
          };
        })
      };
    },
    setMyDropoff: function (token, address, contact) {
      var name = volunteers.filter(function (n) { return volunteerToken(n) === token; })[0];
      if (!name) throw new Error("This link isn't working. Check with whoever sent it to you.");
      addresses[name] = String(address).trim();
      contacts[name] = String(contact).trim();
      return api.getVolunteer(token);
    },
    assignVolunteer: function (key, code, name) {
      admin(key);
      var f = families.filter(function (x) { return x.code === code; })[0];
      if (!f) throw new Error("That family isn't in the sheet anymore. Reload the page.");
      if (name && !volunteers.some(function (v) { return same(v, name); })) throw new Error('Add ' + name + ' as a volunteer first.');
      f.volunteer = name;
      return api.getAdmin(key);
    },
    addFamily: function (key, name, volunteer) {
      admin(key);
      if (!String(name).trim()) throw new Error("Add the family's name.");
      var code = nextCode();
      families.push({ code: code, token: 'demo-family-' + code.toLowerCase() + '-0000', name: name.trim(), volunteer: volunteer, active: true });
      return api.getAdmin(key);
    },
    addVolunteers: function (key, text) {
      admin(key);
      var names = String(text).split(/[\n,]+/).map(function (n) { return n.trim(); }).filter(String);
      if (!names.length) throw new Error('Type at least one name.');
      names.forEach(function (n) { if (!volunteers.some(function (v) { return same(v, n); })) volunteers.push(n); });
      return api.getAdmin(key);
    },
    removeVolunteer: function (key, name) {
      admin(key);
      if (families.some(function (f) { return same(f.volunteer, name); })) throw new Error('Move ' + name + "'s families to someone else first.");
      volunteers = volunteers.filter(function (v) { return !same(v, name); });
      return api.getAdmin(key);
    },
    claimItem: function (id, name, contact) {
      if (!String(name).trim() || !String(contact).trim()) throw new Error('Add your name and a phone number or email.');
      var it = items.filter(function (x) { return x.id === id; })[0];
      if (!it) throw new Error('That item isn\'t on the list anymore.');
      if (it.status !== 'open') throw new Error('Someone just took this one. Could you pick another?');
      it.status = 'claimed';
      it.claimedBy = String(name).trim();
      it.claimerContact = String(contact).trim();
      var f = families.filter(function (x) { return x.code === it.family; })[0];
      return { board: api.getBoard(), dropoff: { volunteer: f.volunteer, address: addresses[f.volunteer] || '', contact: contacts[f.volunteer] || '' } };
    },
    setVolunteerAddress: function (key, name, address) {
      admin(key);
      addresses[name] = String(address).trim();
      return api.getAdmin(key);
    },
    setItemStatus: function (key, id, status) {
      admin(key);
      var it = items.filter(function (x) { return x.id === id; })[0];
      if (!it) throw new Error("That request isn't on the list anymore. Reload the page.");
      it.status = status;
      if (status === 'open') { it.claimedBy = ''; it.claimerContact = ''; }
      return api.getAdmin(key);
    },
    clearFamilyItems: function (key, code) {
      admin(key);
      items = items.filter(function (it) { return it.family !== code; });
      return api.getAdmin(key);
    }
  };

  // index.html's call() uses this instead of the real backend.
  window.GIVING_DEMO = api;

  // A strip above the header for switching between views.
  function addPreviewBar() {
    var bar = document.createElement('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;padding:8px 16px;background:var(--label-bg);color:var(--label-ink);font-weight:700;font-size:.9rem;text-align:center';
    bar.appendChild(document.createTextNode('Demo with made-up data. Changes reset when you reload.'));
    [['Donor view', {}], ['Family view', { f: 'demo-family-a-0000' }], ['Volunteer view', { v: 'demo-volunteer-alex-sample' }], ['Control panel', { admin: ADMIN }]].forEach(function (v) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn quiet';
      button.style.padding = '4px 10px';
      button.textContent = v[0];
      button.addEventListener('click', function () {
        window.GIVING_DEMO_PARAMS = v[1];
        window.scrollTo(0, 0);
        boot();
      });
      bar.appendChild(button);
    });
    document.body.insertBefore(bar, document.body.firstChild);
  }
  if (document.body) addPreviewBar();
  else document.addEventListener('DOMContentLoaded', addPreviewBar);
})();
