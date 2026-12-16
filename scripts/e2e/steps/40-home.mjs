// Home is the style the other pages copy, and it must not change while they
// are restyled. This step looks at it in the four looks and checks the two
// things the restyle could break: the Written rows and the site's own bar and
// footer staying out of home (it has its own).
import assert from "node:assert/strict";
import { shootLooks } from "../looks.mjs";

export const steps = [
  {
    name: "home-unchanged",
    async run(ctx) {
      const { page } = ctx;

      await shootLooks(ctx, "home", {
        path: "/",
        async ready(p) {
          await p.getByRole("heading", { name: "Written", exact: true }).waitFor();
          await p.getByRole("heading", { name: "Say hello", exact: true }).waitFor();
        },
      });

      // The three newest articles, each a link into the blog.
      const rows = page.locator("#written ul > li > a");
      assert.equal(await rows.count(), 3, "the Written scene lists three posts");
      for (const href of await rows.evaluateAll((links) => links.map((a) => a.getAttribute("href")))) {
        assert.match(href ?? "", /^\/blog\/.+/, `a Written row must link into /blog, got ${href}`);
      }

      // Home carries its own bar and its own contact footer, so the shell's are hidden.
      assert.ok(await page.locator(".site-navbar").isHidden(), "the site navbar must be hidden on home");
      assert.ok(await page.locator(".site-footer").isHidden(), "the site footer must be hidden on home");
    },
  },
];
