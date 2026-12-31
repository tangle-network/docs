# Tangle Docs

The source of [docs.tangle.tools](https://docs.tangle.tools): guides and references for Tangle Sandbox, Tangle Router and your Tangle account.

The pages are written in [MDX](https://mdxjs.com/), a version of [Markdown](https://www.markdownguide.org/), and built with [Nextra](https://nextra.site/docs). The site began as a fork of [Vercel's Turborepo docs](https://github.com/vercel/turbo/tree/main/docs).

### Directory structure

| Folder     | Description                                                                                |
| ---------- | ------------------------------------------------------------------------------------------ |
| components | Dedicated directory for documentation related ui-components to be imported into mdx pages. |
| public     | Images, redirects and other files served as they are.                                      |
| pages      | Dedicated directory for documentation content.                                             |

### Rebuild after a package is published

The CLI, REST and error references and the limits page are made from the published packages on every build. Nothing starts a build when a package is published. To take a new version, open the project `tangle-docs` in Netlify, then **Deploys** > **Trigger deploy** > **Deploy project**; merging any pull request into `main` does the same.

If a page still names a command, option or code that the new version dropped, the build stops and the site online stays as it was. The end of the build log lists each file and line and what to do.

### Updating or Adding Content

Merge `origin/main` before qualification. For content-only changes, check changed links, examples, and formatting. For affected rendering or integration paths, retain the former build through the canonical local gate:

```bash
beelink-gate auto https://github.com/tangle-network/docs.git <full-sha> -- yarn build
```

The launcher uses the repository's pinned Corepack/Yarn and performs the immutable install. `yarn build` includes the Next build, sitemap, and Pagefind search output. Automatic develop/staging/main build CI is retired; a local build is not publication proof. Verify the affected served page through the existing publication owner before claiming a documentation deployment. Workflow and documentation-only changes use YAML and content checks.

For updating or adding content to the docs site, builders simply need to follow the below instructions. Please note,
if image assets are added to a given section you must provide both a dark and light version of the image.

**Updating existing content**

1. Navigate to the desired page to update (e.g. `/pages/overview.mdx`)
2. Make applicable changes
3. Test those changes locally `yarn install && yarn dev`

**Adding content for existing section**

1. Navigate to the desired documentation section (e.g. `/pages/overview.mdx/`)
2. Create a new mdx file that represents new page for desired section (e.g. `advanced.mdx`)
3. Write desired content for the new mdx file
4. Update the `_meta.json` file within the section directory to include your new page into the navigation
5. Test those changes locally `yarn install && yarn dev`. We request that you also run Prettier.

**Note:** To create a section with dropdown navigation, simply create a folder and specify the new navigation in `_meta.json`, create new your new files in the new directory along with its own `_meta.json` to outline the desired
navigation.

## 🚀 Quick start

1.  **Clone the repo**

    ```bash
    # create a new folder to get going
    git clone https://github.com/tangle-network/docs.git
    ```

2.  **Install dependencies**

    Navigate into your new site's directory and install all dependencies.

    ```bash
    cd docs/
    yarn install
    ```

3.  **Fire the engine**

    Navigate into your new site's directory and use the following command to start the development server locally.

    ```bash
    yarn dev # alias for `yarn start` and `yarn develop`
    ```

4.  **Open the code and start customizing!**

    Your site is now running at `http://localhost:3000/`.

    Edit to see your site update in real-time on save.

5.  **Learn more about Nextra, Next, and nextra-theme-docs**

    - [Documentation](https://nextra.site/docs)
    - [Themes](https://nextra.site/docs/docs-theme)
    - [Guides](https://nextra.site/docs/guide)

<h2 id="contribute"> Contributing </h2>

Interested in contributing to the Tangle docs? Thank you so much for your interest! We are always appreciative for contributions from the open-source community!

If you have a contribution in mind, please check out our [Contribution Guide](./.github/CONTRIBUTING.md) for information on how to do so. We are excited for your first contribution! If you have any further questions, please do not hesitate to reach out on our [Tangle Discord channel](https://discord.com/invite/cv8EfJu3Tn)! We would love to get to know you and your work!

<h2 id="license"> License </h2>

Licensed under <a href="LICENSE">MPL-2.0</a>.

Unless you explicitly state otherwise, any contribution intentionally submitted for inclusion in this crate by you, as defined in the MPL-2.0 license, shall be licensed as above, without any additional terms or conditions.
