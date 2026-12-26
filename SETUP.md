# Setting up your site

You'll make a Google Sheet to hold the information, add a script to it, and publish the page with GitHub Pages.

Use a personal Google account. Work and school accounts often block the kind of access this needs.

## 1. Publish the page

1. On GitHub, click **Fork** at the top of this repository to make your own copy.
2. In your copy, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**. Pick the `main` branch and the `/docs` folder, then click **Save**.
4. After a minute or two, your site's address appears at the top of that page. It looks like `https://yourname.github.io/community-giving/`.

Open it. You'll see the demo, because it isn't connected to a sheet yet.

## 2. Make the Google Sheet

1. Create a new, blank Google Sheet.
2. Go to **Extensions → Apps Script**.
3. Delete what's there, paste in everything from [apps-script/Code.gs](apps-script/Code.gs), and save. Click **Untitled project** at the top to give it a name.
4. Go back to the sheet and reload the page in your browser. A **Giving site** menu appears next to Help, which can take 10 seconds or so.
5. Choose **Giving site → 1. Set up the sheet**. The first time, Google asks for permission. Click **OK** and choose your account. Google may warn that it hasn't verified the app, because it's your own copy. Click **Advanced**, then the link to continue. The script only asks for access to this one spreadsheet. If the tabs don't appear afterward, choose the menu item again.

You should now have five tabs: Families, Items, Settings, Volunteers and People.

## 3. Connect the two

1. In Apps Script, click **Deploy → New deployment**. Click the gear next to **Select type** and choose **Web app**.
2. Set **Execute as** to **Me**, and **Who has access** to **Anyone**, not "Anyone with Google account." Click **Deploy**.
3. Copy the web app address, which ends in `/exec`.
4. On GitHub, open `docs/config.js` in your copy and click the pencil to edit it. Paste the address between the quotes after `apiUrl`, and put in your site's name while you're there. Commit the change.
5. In the sheet's **Settings** tab, paste your site's address from step 1 next to `site_url`.
6. Choose **Giving site → 2. Make private links**.

Your control panel's link is now in the Settings tab, next to `admin_link`. Keep it to yourself.

## 4. Fill in Settings

Anything you leave blank or set to `TBD` stays off the page.

| Setting | What it does |
|---|---|
| `site_url` | Your site's address. Private links are built from it |
| `giving_open` | `Yes` or `No`. `No` stops new claims |
| `give_by`, `request_by` | Dates to show. They aren't enforced |
| `organizer_name`, `organizer_contact` | Who to contact with questions. **Everyone can see these** |
| `money_how` | How to give money. Blank hides the "Give money" box |
| `money_memo` | What donors should write on the check or form |
| `leftover` | What happens to leftover money |
| `max_per_person` | How many requests each person can have |
| `gift_amounts` | Gift card choices, like `20, 25, 50`. Blank turns gift cards off |
| `currency` | The symbol shown before amounts |
| `link_sites` | Only allow links from these sites, like `amazon.com, a.co`. Blank allows any |

## 5. Add people

Open your control panel link.

1. **Add your volunteers,** then copy each one's private link and send it to them. They add their own phone number and drop-off address.
2. **Add your families** and choose a volunteer for each. Donors can't see a family's list until it has a volunteer.
3. **Send each family their own link.** They add each person, then what that person would like.
4. **Share your site's main address** with donors.

If volunteers need a family's phone number or address, put it in the **Delivery notes** column of the Families tab. Only you and that family's volunteer can see it.

Before you invite anyone, try it with a pretend family: add a request, claim it, and look at the volunteer's page.

## Running it

- **A donor backs out:** find the request in the control panel and click **Reopen**.
- **You bought something with the fund:** click **Bought with the fund** on that request.
- **Hide a family:** type `No` in their **Active** column. Their link stops working too.
- **Show a picture:** paste its web address in the Items tab's **Image** column.
- **Replace the control panel link:** clear the values next to `admin_key` and `admin_link`, then make the private links again.

## When it's over

1. Set `giving_open` to `No`. Donors and volunteers can still see what was claimed.
2. Once everything is delivered and nobody needs the information, choose **Giving site → Delete all families, requests and donor info**. Volunteers and settings stay for next time.

Google keeps older versions of the sheet under **File → Version history**. To remove those too, start next time with a new sheet and delete the old one.

## Changing the script later

Paste the new code, then go to **Deploy → Manage deployments → Edit → Version: New version → Deploy**. That keeps the same address. A new deployment would get a new address, and the site would stay on the old one until you updated `config.js`.
