# Community Giving

A free website for matching people who want to give with families who could use a hand. It works for a neighborhood, school, congregation, workplace or club, at any time of year.

Families list what they need. Donors pick something to buy, without ever seeing a name. Volunteers collect everything and deliver it.

![The donor page, showing two families listed by letter with buttons to claim an item](images/donor.png)

It runs on GitHub Pages and a Google Sheet, so there's nothing to pay for and no server to look after.

## Who sees what

| Page | Who it's for | What they see |
|---|---|---|
| Public page | Donors | Families by letter ("Family A", "Child 1"), what they asked for and what's still needed |
| Private family link | One family | Their own list, to add to or remove from. They never see who gave |
| Private volunteer link | One volunteer | Their families' names, first names for gift tags, and which donor is bringing what |
| Private control panel link | The organizer | Everything, plus adding families and volunteers |

Donors don't need an account. When they claim something, they give their name and contact, then see where to drop it off.

## What it does

- **Items or gift cards.** You choose the gift card amounts and how many requests each person gets.
- **No double buying.** Once something is claimed, nobody else can claim it.
- **Give money instead.** Describe how to give, then mark what you bought with the fund.
- **Close when you're done.** One setting stops new claims, and everyone can still see what they signed up for.
- **Clean up afterward.** One menu item deletes the families, first names, requests and donor info.
- **Works on phones,** with light and dark modes.

## Try it

Download this repository and open `docs/index.html` in your browser. Until you connect a Google Sheet, it runs as a demo with made-up data, and a bar at the top switches between the four views.

## Set it up

Follow [SETUP.md](SETUP.md). You need a GitHub account and a personal Google account. You'll copy and paste some code, but you won't write any.

## Make it yours

- **Colors, fonts and corners:** [docs/theme.css](docs/theme.css). Every value is labeled, with separate colors for dark mode.
- **Name and tagline:** [docs/config.js](docs/config.js).
- **Dates, limits, contact info and how to give money:** the Settings tab in your sheet.

To turn everything green, for example, change two lines in `theme.css`:

```css
--header-bg: #1d4a3c;
--accent: #1b6e53;
```

Dark mode has its own copies of both, further down the file.

## Before you use it with real families

- **The private links work like passwords.** Anyone who has one can use it, so send each person only their own.
- **Real names live in your Google Sheet.** Share the sheet only with people who should see them, and never put names in this repository.
- **Anyone who can open the public page can claim something.** There's no sign-in, so check the claims now and then. You can reopen one from the control panel.
- **It's built for small groups.** Google limits how much a free script can do in a day. A few dozen families should be fine.

## For developers

There's no build step and nothing to install. The page is plain HTML and JavaScript, and the data service is one Google Apps Script file.

| File | What it is |
|---|---|
| `docs/index.html` | All four views |
| `docs/theme.css` | Colors, fonts and shape |
| `docs/config.js` | Site name and the data service's address |
| `docs/demo.js` | Made-up data for the demo |
| `apps-script/Code.gs` | The data service |
| `tests/server.test.js` | Checks for the data service. Run `node --test` |

Add `?demo=1` to the address to see the demo on a connected site.

## License

[MIT](LICENSE). Use it, change it and share it for free.
