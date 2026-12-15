[README.md](https://github.com/user-attachments/files/36398023/README.md)
# In Memoriam – Society of Divine Vocations

An installable app (PWA) remembering the deceased members of the Society. Anyone can view the list; only the admin can sign in to add, edit, delete, import or export entries.

- **Front end:** plain HTML/CSS/JS in `public/` (no build step). Works offline once opened; installs on Android, iPhone/iPad, Windows and Mac.
- **Back end:** Netlify Functions in `netlify/functions/` (admin login + member storage in Netlify Blobs).

## Deploy to Netlify

1. Create a free account at netlify.com.
2. Put this folder in a GitHub repository, then in Netlify choose **Add new site → Import an existing project** and select it. (Or install the Netlify CLI, run `npm install`, then `netlify deploy --prod`.) Netlify reads `netlify.toml`; no build command is needed.
3. **Before using admin login**, go to **Site configuration → Environment variables** and add:

   | Variable | Value |
   |---|---|
   | `ADMIN_USERNAME` | the admin username you choose |
   | `ADMIN_PASSWORD` | a long, unique password |
   | `JWT_SECRET` | a long random string (e.g. 40+ random characters) |

4. Trigger a redeploy (**Deploys → Trigger deploy**) so the variables take effect.
5. Open your site, click **Admin sign in**, and add members.

Note: a drag-and-drop deploy of only the `public` folder will **not** work, because the functions are needed for login and storage. Use Git or the CLI.

## Installing on devices

- **Android (Chrome/Edge):** tap *Install app* in the header, or menu → Install.
- **iPhone/iPad (Safari):** Share → *Add to Home Screen*.
- **Windows/Mac (Chrome/Edge):** install icon in the address bar.

Installation requires the site to be served over HTTPS, which Netlify does automatically.

## Using it

- Entries record title, name, birth/death dates (full date, or just month/year or year if unknown), places, profession year, ministry, a short biography and optional photo.
- The home page highlights members whose death anniversary is **today**, and has search, a "this month" view, decade filter and sorting.
- Admin can **Export** JSON/CSV as a backup and **Import** a JSON array (duplicates by name + death date are skipped).

## Security notes

- Credentials live only in Netlify environment variables, never in the code.
- Login returns a signed token valid for 12 hours, kept in the browser tab's session storage; every change is checked on the server.
- Use a strong password. For multiple admins, or Netlify Identity/SSO, extend `netlify/functions/login.mjs`.
- Entries are public by design. Only record what the Society is comfortable publishing.

## Development

`npm install`, then `npm test` runs backend tests. `netlify dev` runs the site locally with functions (requires the Netlify CLI and the variables above in a local `.env`).
