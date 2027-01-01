# Use your own domain

Your app works at any address, so its code doesn't need to change. You need a domain you own, and GitHub Pages turned on.

1. [Verify the domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages) in your GitHub account's settings. This stops other people from using it for their own site.
2. In your repo, open **Settings > Pages**. Enter it under **Custom domain**, and save.
3. Where you bought the domain, add a DNS record:
   - **For a subdomain**, like `app.example.com`: a `CNAME` record that points to `your-name.github.io`, without the repo's name. Use your organization's name if it owns the repo.
   - **For a whole domain**, like `example.com`: four `A` records that point to `185.199.108.153`, `185.199.109.153`, `185.199.110.153` and `185.199.111.153`.
4. Wait for GitHub to find the record. This can take up to a day.
5. Back in **Settings > Pages**, turn on **Enforce HTTPS**.

You don't need a file called `CNAME` in the repo. GitHub ignores it for apps like this one.

The repo's page on GitHub may still show the old address. To change it, select the gear next to **About**.

If it doesn't work, see GitHub's [help with custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/troubleshooting-custom-domains-and-github-pages).
