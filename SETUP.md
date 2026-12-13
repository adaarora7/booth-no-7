# Setting up the long-distance booth

The long-distance booth saves each person's 4 photos online (in Supabase, free)
so the friend who opens the link can see them and add the other 4.

## 1. Make a free Supabase project
1. Go to supabase.com and sign up.
2. Click **New project**. Pick any name (e.g. `booth-no-7`), set a database
   password (save it somewhere, the website doesn't need it), and pick the
   region closest to you. Wait a minute while it sets up.

## 2. Create the photo storage
1. In your project, open **SQL Editor** → **New query**.
2. Paste everything from `supabase-setup.sql` and click **Run**.

## 3. Connect the website
1. Open **Project Settings** → **API Keys** (or **Data API**).
2. Copy the **Project URL** and the **anon public** key.
3. Paste them into `config.js`:
   ```js
   const SUPABASE_URL = "https://your-project.supabase.co";
   const SUPABASE_ANON_KEY = "eyJ…";
   ```
   Never paste the **service_role** / secret key. That one can do anything.

## 4. Put the site online
Your friend can't open `localhost` links, so the site needs to be on the web
(with https, which the camera needs). Free options: Netlify (drag the
Photobooth folder onto app.netlify.com/drop) or GitHub Pages.

You can test both halves on your own computer before that: take your half,
copy the link, and open it in a **private/incognito window** (or a different
browser). A normal tab of the same browser remembers you started that booth,
so it shows you the "send it to your friend" page instead of the invite.
