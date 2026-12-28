# Write posts from Claude Code

You log in once from Claude Code with Google. After that Claude can list your posts, write drafts, edit posts and publish
them, on any computer. The posts go to the same Supabase `blogs` table that `/admin` uses.

This page is the setup, in order, and what to do when something does not work. Nothing here has been done for you: the
build changed no Supabase setting and deployed nothing.

## How it works, in short

- Claude Code talks to `https://ttqteo.dev/api/mcp`.
- The first call has no login, so the site answers 401 and points to Supabase as the login server.
- Claude Code opens your browser. You log in with Google on the site's Allow page (`/oauth/consent`) and press Allow.
- Claude Code gets a token from Supabase and sends it with every call. The site asks Supabase who the token belongs
  to, checks that it is you, and then talks to the `blogs` table with your token. The table policy has the last word.
- There is no service role key in any of this, and there must not be one.

## HTML posts

A normal post is written in Markdown. An HTML post is a whole page with its own CSS and JavaScript, stored and served
exactly as sent. Ask Claude to write one as an HTML page.

**Run this first.** In the Supabase SQL editor, run `supabase/add_blogs_format_column.sql`. It is safe to run twice.
Until then, normal posts work as before and an HTML post cannot be created.

- `create_draft` takes `html` in place of `markdown`. The draft is published with `publish_post`, like any post.
- `update_post` takes `html` to replace the whole page, or `replacements` to change parts of it. Markdown is refused.
- The kind is set when the post is created and never changes. An HTML post is at most 2 MB.
- It can be a chapter of a series, like a normal post: type `guide`, a series tag and a `guide_section`. The chapter page
  shows the frame, and under it a thin bar with links to the previous chapter, the series and the next chapter.

The page runs sandboxed in a frame under the site's 56px bar:

- It needs its own viewport meta tag and its own heading. The site shows no title, date or tags around it.
- `localStorage` and `IndexedDB` throw.
- An embedded YouTube player stays black. Use a picture that links to the video in a new tab.
- A link to another page needs `target="_top"` or `target="_blank"`. In-page links work.
- The first script may see a width of 0, so measure on `resize` or with a `ResizeObserver`.
- Claude cannot upload images. Link to images that are already online.

## 1. Supabase settings, in order

Do these in the Supabase dashboard of the project. The labels may read a little differently from what is written here.

1. **Authentication, URL Configuration.** The Site URL is `https://ttqteo.dev`. Under Redirect URLs, keep the entry for the
   production site and add `http://localhost:3000/**`.
   - The `/**` at the end matters. The login now comes back to `/auth/callback?next=...`, with a query. An entry without
     a wildcard does not match an address that has a query, so the login would be refused. You need the localhost entry
     only to test before the deploy (section 3), and it is safe to leave in.
2. **Authentication, OAuth Server.** Turn the OAuth server on. This is what lets Claude Code log in. Today the project
   answers "OAuth server is disabled".
3. In the same place, turn on **dynamic client registration**. Claude Code registers itself as an app the first time, and
   without this it cannot.
4. In the same place, set the **authorization path** to `/oauth/consent`. Supabase sends your browser to that page on
   the site, with `authorization_id` in the address.
5. Save.

You also need what the table policy already needs, from `supabase/restrict_blogs_to_admin.sql`: your user has
`app_metadata.admin = true`, and `ADMIN_EMAIL` is set in Vercel to your email. If `/admin` saves posts today, both are done.

## 2. The two commands, on each computer

```
claude mcp add --transport http ttqteo https://ttqteo.dev/api/mcp
claude mcp login ttqteo
```

The first one only adds the address. The second opens the browser for the login. After it, ask Claude to list your posts.

## 3. Test the login from localhost, before the deploy

You can try everything on your own computer against the real Supabase project, before anything is deployed. Nothing in
the project is written by the steps below until you ask Claude to write a post.

1. Make sure `.env.local` has the real `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `ADMIN_EMAIL`, and
   start the site with `pnpm dev`. It runs on `http://localhost:3000`.
2. Check the endpoint without any login. Both of these need only the running site:
   ```
   curl -i -X POST http://localhost:3000/api/mcp
   curl http://localhost:3000/.well-known/oauth-protected-resource/api/mcp
   ```
   The first must answer `401` and have a `WWW-Authenticate` line with `resource_metadata=` and `scope="email"`. The second
   must show `"resource": "http://localhost:3000/api/mcp"` and `"authorization_servers"` with your Supabase address and `/auth/v1`.
3. Add the local address with its own name, so it cannot be confused with the real one:
   ```
   claude mcp add --transport http ttqteo-local http://localhost:3000/api/mcp
   claude mcp login ttqteo-local
   ```
4. Supabase builds the Allow page address from the Site URL and the authorization path. If the browser opens on
   `ttqteo.dev` instead of `localhost`, the Site URL is still the live one and the live site does not have the Allow page
   yet. In that case set the Site URL to `http://localhost:3000` for the test only, and put it back to `https://ttqteo.dev`
   as soon as you are done. This is how Supabase is described to work. It was not checked against your project.
5. Log in with Google, press Allow, and ask Claude to list your posts.
6. When you are done: `claude mcp remove ttqteo-local`.

## 4. Check that the token has `app_metadata.admin`

The table policy reads `app_metadata.admin` from the token itself, not from the user row. A token made before you set the
claim does not have it, and without it the table hides drafts and drops writes without an error. So the endpoint checks it
first and refuses with a 403 that says so:

> This is the admin account, but its login token has no app_metadata.admin claim ...

How to read the answers of the endpoint:

| Answer | Meaning | What to do |
|---|---|---|
| 401 | No login, a bad token, or an expired one | Claude Code logs in again by itself, or run `claude mcp login ttqteo` |
| 403, "not the admin of this site" | You logged in with another Google account, or `ADMIN_EMAIL` is not set on the site | Log in with the admin account, and check `ADMIN_EMAIL` in Vercel |
| 403, "no app_metadata.admin claim" | The account is right, the token has no claim | See below |
| 503 | Supabase Auth could not be reached | Wait a few seconds and try again. Claude Code does not need a new login |

If you get the claim error:

1. In the Supabase SQL editor, check that the claim is set on the user:
   ```sql
   select email, raw_app_meta_data from auth.users where email = '<ADMIN_EMAIL>';
   ```
   `raw_app_meta_data` must contain `"admin": true`. If it does not, run the `update auth.users ...` statement at the top
   of `supabase/restrict_blogs_to_admin.sql`.
2. Log in again (`claude mcp login ttqteo`). The claim goes into a token only when the token is made, so a token from
   before the change never gets it.
3. If the claim is set, you logged in again, and the answer is still the claim error, then Supabase does not put the
   claim into tokens that an OAuth app receives. The build design expects it does, from reading the Supabase source, but
   it was not seen on a live token. Stop there and report it. **Do not work around it with a service role key.** A
   service role key skips the table policy, which is the one thing that keeps other accounts out of the posts.

## 5. Take access away

- **One computer:** `claude mcp remove ttqteo` removes the address and the login from Claude Code.
- **One app:** in the Supabase dashboard, open Authentication, OAuth Server, and delete the app that Claude Code
  registered. There may be one for each computer, named by the client. This stops its tokens from being renewed.
- **Everyone, at once, without touching Supabase:** unset or change `ADMIN_EMAIL` in Vercel and redeploy. The endpoint
  then answers 403 to everyone. `/admin` stops working for you too, because it uses the same setting.
- **At the table:** remove the claim from your user with
  ```sql
  update auth.users set raw_app_meta_data = raw_app_meta_data - 'admin' where email = '<ADMIN_EMAIL>';
  ```
  This also stops `/admin` from saving. A token that was made before keeps the claim until it expires, about an hour.

Tokens are not written to any log by the site. If you think one leaked, delete the app as above and log in again.
